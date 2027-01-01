"""Manual Apple silicon experiment. Only fixed categories leave the temporary directory."""
import csv
import gzip
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPT = "synthetic-test-10727"
KEY = "synthetic-only"
CONTROLS = ["default", "off", "strict"]
CLIENTS = ["claude-code", "codex-cli", "gemini-cli"]


def prepare(archive_dir, pin, code):
    with (HERE.parent / "artifacts.csv").open() as manifest:
        record = next(row for row in csv.DictReader(manifest) if row["pin"] == pin)
    archive = archive_dir / record["url"].split("/")[-1]
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != record["sha256"]:
            sys.exit("LAB01 Archive digest mismatch. Obtain the exact release in artifacts.csv.")
        source.seek(0)
        with tarfile.open(fileobj=source) as package:
            package.extractall(code, filter="data")


def command(pin, package, home, control, endpoint, env):
    off = control != "default"
    strict = control == "strict"
    if pin == "claude-code":
        env.update(ANTHROPIC_BASE_URL=endpoint, ANTHROPIC_API_KEY=KEY, CLAUDE_CODE_TMPDIR=env["TMPDIR"])
        if off:
            env["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1"
        args = [package / "claude", "--model", "claude-sonnet-4-5"]
        if strict:
            env.update(DISABLE_TELEMETRY="1", DISABLE_ERROR_REPORTING="1", DO_NOT_TRACK="1",
                       CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL="1")
            settings = {"includeGitInstructions": False, "skipWebFetchPreflight": True}
            args += ["--bare", "--no-session-persistence", "--settings", json.dumps(settings)]
        return args + ["-p", PROMPT]
    if pin == "codex-cli":
        env.update(CODEX_HOME=str(home / ".codex"), CODEX_API_KEY=KEY)
        (home / ".codex").mkdir()
        binary = package / "vendor/aarch64-apple-darwin/bin/codex"
        args = [binary, "exec", "--skip-git-repo-check", "-m", "gpt-5.4", "-c", f'openai_base_url="{endpoint}/v1"']
        if off:
            args += ["-c", "analytics.enabled=false"]
        if strict:
            args += ["--ephemeral"]
            for setting in ("feedback.enabled=false", "features.plugins=false", "features.statsig_gates=false",
                            "check_for_update_on_startup=false", 'otel.metrics_exporter="none"',
                            'otel.exporter="none"', 'otel.trace_exporter="none"'):
                args += ["-c", setting]
        return args + [PROMPT]
    env.update(GOOGLE_GEMINI_BASE_URL=endpoint, GEMINI_API_KEY=KEY, GEMINI_CLI_TRUST_WORKSPACE="true")
    settings = {"security": {"auth": {"selectedType": "gemini-api-key"}}}
    if off:
        settings["privacy"] = {"usageStatisticsEnabled": False}
    if strict:
        settings["telemetry"] = {"enabled": False, "logPrompts": False, "traces": False}
    (home / ".gemini").mkdir()
    (home / ".gemini/settings.json").write_text(json.dumps(settings))
    return [Path(shutil.which("node")).resolve(), package / "bundle/gemini.js", "-p", PROMPT, "-m", "gemini-2.5-flash"]


def request_ids(pin, obj, headers):
    if pin == "claude-code":
        return [json.loads(obj["metadata"]["user_id"]).get("device_id")]
    if pin == "codex-cli":
        metadata = obj["client_metadata"]
        turn = "x-codex-turn-metadata"
        return [metadata.get("x-codex-installation-id"),
                json.loads(metadata.get(turn, "{}")).get("installation_id"),
                json.loads(headers.get(turn, "{}")).get("installation_id")]
    return [headers.get("x-gemini-api-privileged-user-id")]


def compare_ids(pin, home, values):
    if all(v is None for v in values):
        return ["absent"] * len(values) + ["-"] * (3 - len(values))
    if pin == "claude-code":
        disk = json.loads((home / ".claude.json").read_text())["userID"]
    else:
        folder = ".codex" if pin == "codex-cli" else ".gemini"
        disk = (home / folder / "installation_id").read_text().strip()
    if not disk:
        raise ValueError
    return [("absent" if v is None else "match" if v == disk else "different") for v in values] + ["-"] * (3 - len(values))


def listener(pin, home, results):
    class Receiver(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            self.send_error(426)

        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            if self.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
            if PROMPT.encode() in body:
                fields = request_ids(pin, json.loads(body), self.headers)
                results.append((fields, "yes" if str(home.parent / "work").encode() in body else "no"))
            self.send_error(400)

    return Receiver


def run_client(code, root, env, args, port, *, private_sockets=False):
    policy = (HERE / "loopback.sb").read_text().replace(":PORT", ":" + str(port))
    if private_sockets:
        policy += """
(allow network-bind network-inbound (local unix-socket (subpath (param "ROOT"))))
(allow network-outbound (remote unix-socket (subpath (param "ROOT"))))
(deny process-exec (literal "/bin/ps") (literal "/usr/bin/pgrep") (literal "/usr/sbin/lsof") (literal "/usr/bin/top"))
"""
    runner = ["/usr/bin/sandbox-exec", "-D", f"CODE={code}", "-D", f"ROOT={root}", "-p", policy]
    with subprocess.Popen(runner + args, cwd=root / "work", env=env, start_new_session=True,
                          stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
        try:
            proc.wait(timeout=45)
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


def capture(code, root, receiver, configure):
    for folder in ("home", "work", "tmp"):
        (root / folder).mkdir()
    env = dict(HOME=str(root / "home"), TMPDIR=str(root / "tmp"), SHELL="/bin/sh", PATH="/bin:/usr/bin:/usr/sbin",
               LANG="en_US.UTF-8", LC_ALL="en_US.UTF-8", TZ="America/New_York", TERM="dumb", USER="audit")
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), receiver) as server:
        server.daemon_threads = False
        server.handle_error = lambda *_: errors.append(True)
        args = configure(env, f"http://127.0.0.1:{server.server_port}")
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            run_client(code, root, env, args, server.server_port)
        finally:
            server.shutdown()
    if errors:
        sys.exit("LAB08 Receiver could not finish a request. Check the pinned protocol and local test settings.")


def measure(pin, code, control):
    rows = []
    with tempfile.TemporaryDirectory(dir="/private/tmp") as scratch:
        root = Path(scratch)
        home = root / "home"

        def configure(env, endpoint):
            return command(pin, code / "package", home, control, endpoint, env)

        capture(code, root, listener(pin, home, rows), configure)
        if not rows:
            sys.exit("LAB02 No complete prompt comparison. Check the sandbox, runtime and pinned request format.")
        # Claude Code can write its profile ID after the first POST.
        try:
            return [[*compare_ids(pin, home, values), cwd] for values, cwd in rows]
        except (OSError, ValueError, KeyError):
            sys.exit("LAB07 Profile comparison unavailable. Check the pinned client’s storage format.")


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64":
        sys.exit("LAB03 Supply one archive directory on Apple silicon macOS with Node 24 and Python 3.12+.")
    output = []
    for pin in CLIENTS:
        with tempfile.TemporaryDirectory(dir="/private/tmp") as code:
            prepare(Path(sys.argv[1]), pin, Path(code))
            for control in CONTROLS:
                for seq, row in enumerate(measure(pin, Path(code), control), 1):
                    ref = f"{pin}-en-{control}-{seq}"
                    output.append([ref, pin, control, seq, *row])
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow("request,pin,control,post,primary_id,turn_body,turn_header,cwd".split(","))
    writer.writerows(output)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("LAB04 Client exceeded 45 seconds. Check the local runtime and sandbox compatibility.")
    except (OSError, tarfile.TarError, StopIteration):
        sys.exit("LAB05 Cannot read archives or run a local dependency. Check filenames, Node and sandbox-exec.")
    except Exception:
        sys.exit("LAB06 Experiment incomplete for an unknown reason. Check the documented environment before repeating.")
