"""Check two macOS Grok binaries with a disposable profile and two loopback destinations."""
import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import threading
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

import background
import compare

PROMPT = "synthetic-fixture-10727 fn fixture_probe() { /* SYNTHETIC-CODE */ }"
PROVIDER_KEY = "fixture-synthetic-model-key"
VENDOR_KEY = "xai-" + "0" * 55
MARKERS = ("codex-marker-10727", "claude-marker-10727", "untracked-marker-10727")
OVERRIDE = "00000000-0000-4000-8000-000000000017"
HARDWARE = {
    "model": "AA000XX/A",
    "serial": "ZZTEST10001",
    "uuid": "00000000-0000-4000-8000-000000000001",
    "seid": "01" * 16,
}
OFF = dict(DISABLE_TELEMETRY="1", DISABLE_ERROR_REPORTING="1", GROK_TELEMETRY_ENABLED="0",
           GROK_TELEMETRY_TRACE_UPLOAD="0", GROK_TELEMETRY_MIXPANEL_ENABLED="0")


def unpack(folder, target, pin):
    target.mkdir()
    with (compare.HERE.parent / "artifacts.csv").open() as ledger:
        release = next(row for row in csv.DictReader(ledger) if row["pin"] == pin)
    archive = folder / Path(release["url"]).name
    binary = target / "grok"
    with archive.open("rb") as raw:
        if hashlib.file_digest(raw, "sha256").hexdigest() != release["sha256"]:
            sys.exit("GRK01 File digest mismatch. Check the release ledger and download both pinned builds.")
        raw.seek(0)
        if pin == "grok-unified":
            with binary.open("wb") as out:
                shutil.copyfileobj(raw, out)
        else:
            script = "process.stdin.pipe(require('node:zlib').createBrotliDecompress()).pipe(process.stdout)"
            with tarfile.open(fileobj=raw) as package, binary.open("wb") as out:
                member = package.extractfile("package/bin/grok.br")
                subprocess.run(["node", "-e", script], input=member.read(), stdout=out,
                               stderr=subprocess.DEVNULL, check=True, env={"PATH": os.environ["PATH"]})
    binary.chmod(0o700)


def profiler(root, change):
    # The sandbox denies the real profiler. Test only the exact query in the shipped binaries.
    values = HARDWARE.copy()
    if change in values:
        values[change] = "2" + values[change][1:]
    stub = root / "bin/system_profiler"
    stub.write_text(f"""#!/bin/sh
[ "$*" = "SPHardwareDataType SPSecureElementDataType" ] || exit 2
echo ran > "$HOME/probed"
echo '      Model Number: {values["model"]}'
echo '      Serial Number (system): {values["serial"]}'
echo '      Hardware UUID: {values["uuid"]}'
echo '        SEID: {values["seid"]}'
""")
    stub.chmod(0o700)


def agent_id(home, control):
    if control == "override":
        return OVERRIDE
    return str(UUID((home / ".grok/agent_id").read_text().strip()))


def classify(route, headers, body, agent):
    if any(marker.encode() in body or marker in str(headers) for marker in MARKERS):
        raise ValueError
    if agent.encode() in body or any(value.encode() in body or value in str(headers) for value in HARDWARE.values()):
        raise ValueError
    payload = json.loads(body)
    messages = payload["input" if route == "xAI" else "messages"]
    if PROMPT not in str(messages):
        raise ValueError
    expected = VENDOR_KEY if route == "xAI" else PROVIDER_KEY
    if headers["Authorization"] != "Bearer " + expected:
        raise ValueError
    system = str(messages[0]["content"]).lower()
    title = "title" in system and "a short" in system and len(messages) == 2
    header = headers.get("x-grok-agent-id", "")
    if header and header != agent:
        raise ValueError
    return route, "title" if title else "main", header == agent


def receiver(context, home, rows, control):
    class Receiver(BaseHTTPRequestHandler):
        route = "custom"
        timeout = 8

        def log_message(self, *args):
            pass

        def do_CONNECT(self):
            if self.route != "custom" or self.path != "api.x.ai:443":
                raise ValueError
            self.send_response_only(200)
            self.end_headers()
            with context.wrap_socket(self.connection, server_side=True) as local:
                Vendor(local, self.client_address, self.server)

        def do_GET(self):
            if self.route == "xAI":
                self.send_error(404)
                return
            data = b'{"object":"list","data":[{"id":"fixture","object":"model","created":10000,"owned_by":"xai"}]}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            path = "/v1/responses" if self.route == "xAI" else "/v1/chat/completions"
            size = int(self.headers["Content-Length"])
            if self.path != path or not 0 < size < 1_000_000:
                raise ValueError
            agent = agent_id(home, control)
            rows.append(classify(self.route, self.headers, self.rfile.read(size), agent))
            self.send_error(404 if self.route == "xAI" else 401)

    class Vendor(Receiver):
        route = "xAI"

    return Receiver


def run(code, root, context, control):
    home = root / "home"
    rows, errors = [], []
    probe = home / "probed"
    probe.unlink(missing_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), receiver(context, home, rows, control)) as server:
        server.daemon_threads = False
        server.handle_error = lambda *_: errors.append(True)
        endpoint = f"http://127.0.0.1:{server.server_port}"
        settings = "" if control == "default" else "[features]\ntelemetry = false\n[telemetry]\ntrace_upload = false\n"
        (home / ".grok/config.toml").write_text(settings + f"""[models]
default = "fixture"
[model.fixture]
model = "fixture"
name = "fixture"
base_url = "{endpoint}/v1"
env_key = "LOCAL_FIXTURE_KEY"
api_backend = "chat_completions"
context_window = 128000
max_completion_tokens = 1024
""")
        cert = str(root / "ca.crt")
        env = dict(HOME=str(home), GROK_HOME=str(home / ".grok"), TMPDIR=str(root / "tmp"),
                   USER="fixture", TERM="dumb", PATH=f"{root}/bin:/bin:/usr/bin", SHELL="/bin/sh", LANG="en_US.UTF-8",
                   LOCAL_FIXTURE_KEY=PROVIDER_KEY, HTTPS_PROXY=endpoint, HTTP_PROXY=endpoint,
                   NO_PROXY="127.0.0.1,localhost", SSL_CERT_FILE=cert, NODE_EXTRA_CA_CERTS=cert)
        if control != "no-xai-key":
            env["XAI_API_KEY"] = VENDOR_KEY
        if control != "default":
            env.update(OFF)
        if control == "override":
            env["GROK_AGENT_ID"] = OVERRIDE
        if control == "no-refresh":
            env["GROK_TITLE_REFRESH"] = "0"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            compare.run_client(code, root, env, [code / "grok", "-m", "fixture", "-p", PROMPT],
                               server.server_port, private_sockets=True)
        finally:
            server.shutdown()
    if errors:
        sys.exit("GRK02 Receiver comparison incomplete. Check the TLS fixture, routes and synthetic markers.")
    main = [match for host, kind, match in rows if host == "custom" and kind == "main"]
    if len(main) != 1 or any(kind != "title" and host == "xAI" for host, kind, _ in rows):
        sys.exit("GRK03 Expected one main POST to the custom provider. Check local IPC and the model settings.")
    titles = [host for host, kind, _ in rows if kind == "title"]
    return control, probe.exists(), main[0], titles.count("xAI"), titles.count("custom")


def series(code, context, ca, controls):
    with TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        for sub in ("bin", "tmp", "work", "home/.grok", "home/.codex", "home/.claude"):
            (root / sub).mkdir(parents=True)
        profiler(root, controls[0])
        shutil.copyfile(ca, root / "ca.crt")
        for client, marker in zip(("codex", "claude"), MARKERS):
            (root / f"home/.{client}/history.jsonl").write_text(json.dumps({"display": marker}) + "\n")
        (root / "work/untracked.txt").write_text(MARKERS[2])
        results, ids = [], []
        for control in controls:
            results.append(run(code, root, context, control))
            ids.append(agent_id(root / "home", control))
        return results, ids


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("node"):
        sys.exit("GRK04 Supply the archive directory on Apple silicon macOS with Python 3.12+ and Node 24.")
    with TemporaryDirectory(dir="/private/tmp") as folder, ThreadPoolExecutor(5) as pool:
        base = Path(folder)
        context = background.fixture(base, ["api.x.ai"])
        jobs = {}
        cases = [("default", "off"), ("no-refresh",), ("no-xai-key",), ("override",)]
        cases.extend((field,) for field in HARDWARE)
        for pin in ("grok-npm", "grok-unified"):
            code = base / pin
            unpack(Path(sys.argv[1]), code, pin)
            jobs[pin] = [pool.submit(series, code, context, base / "ca.crt", controls)
                         for controls in cases]
        print("build control profiler_ran agent_id_on_main xai_title_posts custom_title_posts")
        for pin, runs in jobs.items():
            ids = {}
            for job in runs:
                rows, profiles = job.result()
                for row, profile in zip(rows, profiles, strict=True):
                    ids[row[0]] = profile
                    print(pin, *row, flush=True)
            print(pin, "same_profile", ids["default"] == ids["off"],
                  "same_hardware_fresh_profile", ids["default"] == ids["no-refresh"],
                  "changed_id", [field for field in HARDWARE if ids[field] != ids["default"]])


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("GRK05 Local client exceeded 45 seconds. Check sandbox and runtime compatibility.")
    except subprocess.CalledProcessError:
        sys.exit("GRK06 Certificate or binary setup incomplete. Verify OpenSSL and Node 24.")
    except (OSError, ValueError, tarfile.TarError, KeyError, StopIteration):
        sys.exit("GRK07 Missing input or profile state. Check the archive names, runtime and writable temp space.")
    except Exception:
        sys.exit("GRK08 Offline comparison interrupted for an unknown reason. Report the code and runtime versions.")
