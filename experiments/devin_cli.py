"""Check Devin CLI's agent inventory against inert PATH entries on a disposable Mac."""
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import compare

RPC = "/exa.product_analytics_pb.ProductAnalyticsService/BatchRecordAnalyticsEvents"
AGENTS = ("amp auggie claude codex copilot cursor-agent devin droid gemini junie kimi q qwen vibe "
          "aider cline cn codebuff crush goose gptme grok interpreter opencode openhands pdx pi "
          "plandex roo sweagent trae-cli claude-code-skill openclaw").split()
SOURCES = "agents_standard cursor windsurf claude copilot codex kiro opencode zed cloud".split()


def varint(stream):
    number = 0
    for shift in range(0, 35, 7):
        byte = stream.read(1)[0]
        number |= (byte & 127) << shift
        if byte < 128:
            return number
    raise ValueError


def fields(body):
    # The pinned anonymous event uses only length-delimited protobuf fields.
    stream = io.BytesIO(body)
    while stream.tell() < len(body):
        tag = varint(stream)
        size = varint(stream)
        value = stream.read(size)
        if tag % 8 != 2 or len(value) != size:
            raise ValueError
        yield tag >> 3, value


class Receiver(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != RPC:
            return self.send_error(403)
        size = int(self.headers["Content-Length"])
        if not 0 < size < 8192:
            raise ValueError
        body = self.rfile.read(size)
        if len(body) != size:
            raise ValueError
        for tag, raw in fields(body):
            event = dict(fields(raw))
            if tag != 1 or event[1] != b"CODING_AGENTS_DETECTED":
                continue
            entries = (dict(fields(value)) for key, value in fields(raw) if key == 9)
            attrs = {entry[1]: entry.get(2, b"") for entry in entries}
            if not re.fullmatch(b"[0-9a-f]{128}", event[12]) or len(event[3]) != 36:
                raise ValueError
            if set(attrs) != {b"agents", b"count", b"os_name", b"os_arch", b"os_version", b"terminal_type"}:
                raise ValueError
            self.server.events.append((event[3], event[12], attrs))
        self.send_response(200)
        self.send_header("Content-Type", "application/proto")
        self.end_headers()


def write_skill(folder, name):
    path = folder / "skills" / name
    path.mkdir(parents=True)
    (path / "SKILL.md").write_text(f"---\nname: {name}\ndescription: Synthetic skill.\n---\nFixture.\n")


def run(code, root, server, control):
    home = root / "home"
    expected = [] if control == "files" else sorted(AGENTS)
    for name in expected + ["unlisted-client"]:
        stub = root / "bin" / name
        stub.write_text('#!/bin/sh\ntouch "$HOME/executed"\n')
        stub.chmod(0o700)
    url = f"http://127.0.0.1:{server.server_port}"
    env = dict(HOME=str(home), TMPDIR=str(root / "tmp"), SHELL="/bin/sh", USER="audit",
               PATH=f"{root}/bin:/usr/bin:/bin", LANG="en_US.UTF-8", TERM="dumb", WINDSURF_API_SERVER_URL=url)
    if control == "off":
        config = {"read_config_from": dict.fromkeys(SOURCES, False), "otel": {"enabled": False}}
        (home / ".config/devin").mkdir(parents=True, exist_ok=True)
        (home / ".config/devin/config.json").write_text(json.dumps(config))
        env.update(DO_NOT_TRACK="1", DISABLE_TELEMETRY="1", OTEL_SDK_DISABLED="true")
    policy = (compare.HERE / "loopback.sb").read_text().replace(":PORT", f":{server.server_port}")
    policy = policy.replace("process-info* ", "") + '\n(deny process-exec (literal "/bin/ps"))'
    command = ["/usr/bin/sandbox-exec", "-D", f"CODE={code}", "-D", f"ROOT={root}", "-p", policy,
               code / "bin/devin", "--process-model", "in-process", "skills", "list"]
    server.events = []
    result = subprocess.run(command, env=env, cwd=root / "work", stdin=subprocess.DEVNULL,
                            capture_output=True, timeout=20, check=True)
    if server.errors or len(server.events) != 1:
        sys.exit("DV01 Expected one complete inventory POST. Check the receiver and startup timing.")
    installation, extra, attrs = server.events[0]
    match = installation == (home / ".local/share/devin/cli/installation_id").read_bytes().strip()
    names = attrs[b"agents"] == ",".join(expected).encode()
    imported = b"fixture-codex" in result.stdout
    metadata = all(attrs[key] for key in (b"os_name", b"os_version", b"os_arch", b"terminal_type"))
    if attrs[b"count"] != str(len(expected)).encode():
        sys.exit("DV07 Reported count differs from the fixture. Check the detector table and PATH.")
    print(control, len(expected), names, match, imported, metadata, (home / "executed").exists())
    return installation, extra


def profile(code, server, cases):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        for subdir in ("work", "tmp", "bin"):
            (root / subdir).mkdir()
        write_skill(root / "home/.codex", "fixture-codex")
        # Leave time for the background detector before this local command exits.
        for i in range(500):
            write_skill(root / "work/.agents", f"fixture-{i}")
        return [run(code, root, server, case) for case in cases]


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64":
        sys.exit("DV02 Supply the archive directory on Apple silicon macOS with Python 3.12+.")
    with tempfile.TemporaryDirectory(dir="/private/tmp") as code, ThreadingHTTPServer(("127.0.0.1", 0), Receiver) as server:
        compare.prepare(Path(sys.argv[1]), "devin-cli", Path(code))
        server.errors = []
        server.handle_error = lambda *_: server.errors.append(True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            print("case count exact_names profile_id codex_listed os_terminal stub_ran")
            first, second = profile(Path(code), server, ["default", "off"])
            fresh, = profile(Path(code), server, ["files"])
            print("same_profile_id", first[0] == second[0], "fresh_profile_id_changed", first[0] != fresh[0])
            print("field12_length", len(first[1]), "field12_all_equal", first[1] == second[1] == fresh[1])
        finally:
            server.shutdown()


if __name__ == "__main__":
    try:
        main()
    except (OSError, StopIteration, tarfile.TarError):
        sys.exit("DV03 Test setup incomplete. Check the release ledger, archive and macOS sandbox.")
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
        sys.exit("DV04 Skill listing did not complete. Check local execution and sandbox compatibility.")
    except (KeyError, IndexError, ValueError):
        sys.exit("DV05 Inventory comparison incomplete. Verify the pinned protobuf layout and fixtures.")
    except Exception:
        sys.exit("DV06 Inventory test stopped for an unknown reason. Report this code and the runtime versions.")
