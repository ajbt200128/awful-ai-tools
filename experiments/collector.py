"""Opt-in loopback collector. Print counts and matches for fixed synthetic values only."""
import csv
import json
import os
import subprocess
import sys
import tarfile
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import background
import compare

SKILL = "fixture-skill-10727"
USER = "fixtureusername10727"
CASES = {"copilot-cli": ["no-endpoint", "endpoint", "off", "sdk-off", "content"],
         "opencode-cli": ["no-endpoint", "endpoint", "ai", "ai-sdk-off"]}
TRACES = "/v1/traces"
METRICS = "/v1/metrics"


def read_body(request):
    if request.headers.get("Transfer-Encoding") == "chunked":
        body = bytearray()
        while size := int(request.rfile.readline(), 16):
            body.extend(request.rfile.read(size))
            if request.rfile.read(2) != b"\r\n":
                raise ValueError
        return bytes(body)
    return request.rfile.read(int(request.headers["Content-Length"]))


def receiver(rows):
    class Collector(BaseHTTPRequestHandler):
        timeout = 8

        def log_message(self, *args):
            pass

        def do_CONNECT(self):
            self.send_error(403)

        def do_POST(self):
            body = read_body(self)
            if self.path in ("/v1/responses", "/v1/chat/completions"):
                if compare.PROMPT.encode() in body:
                    rows.append(("model", b""))
                self.send_error(400)
                return
            if self.path not in (TRACES, METRICS, "/v1/logs"):
                raise ValueError
            rows.append((self.path, body))
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b"{}")

    return Collector


def configure_client(pin, code, root, env, endpoint, case):
    args = background.client(pin, code, root, "strict", env, endpoint)
    env["OTEL_EXPORTER_OTLP_PROTOCOL"] = "http/json"
    if case != "no-endpoint":
        env["OTEL_EXPORTER_OTLP_ENDPOINT"] = endpoint
    if case in ("sdk-off", "ai-sdk-off"):
        env["OTEL_SDK_DISABLED"] = "true"
    if pin == "copilot-cli":
        skill = root / f"work/.github/skills/{SKILL}"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text(f"---\nname: {SKILL}\ndescription: A synthetic skill for tests.\n---\nNo action.\n")
        if case in ("off", "sdk-off"):
            env.update(COPILOT_OTEL_ENABLED="false", OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT="NO_CONTENT")
        if case == "content":
            env["OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT"] = "true"
        return args + ["--disable-client-telemetry"]
    config = json.loads(env["OPENCODE_CONFIG_CONTENT"])
    config["username"] = USER
    if case in ("ai", "ai-sdk-off"):
        config["experimental"] = {"openTelemetry": True}
    env["OPENCODE_CONFIG_CONTENT"] = json.dumps(config)
    return args


def summarize(rows):
    if not any(route == "model" for route, _ in rows):
        sys.exit("OT01 No model POST matched the fixture. Check the custom provider and sandbox.")
    signals = [route for route, _ in rows]
    bodies = [body for route, body in rows if route != "model"]
    attributes = [(a["key"], json.dumps(a["value"])) for route, body in rows if route == TRACES
                  for resource in json.loads(body)["resourceSpans"] for scope in resource["scopeSpans"]
                  for span in scope["spans"] for a in span.get("attributes", [])]

    def matched(key, marker):
        return any(field == key and marker in value for field, value in attributes)

    return [signals.count(TRACES), signals.count(METRICS), signals.count("/v1/logs"),
            any(compare.PROMPT.encode() in b for b in bodies),
            matched("github.copilot.context.skills", SKILL), matched("gen_ai.input.messages", compare.PROMPT),
            matched("ai.prompt.messages", compare.PROMPT), matched("ai.telemetry.metadata.userId", USER)]


def measure(code, pin, case):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        rows = []
        background.fixture(root)
        compare.capture(code, root, receiver(rows),
                        lambda env, url: configure_client(pin, code, root, env, url, case))
        return [pin, case, *summarize(rows)]


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64":
        sys.exit("OT02 Supply an archive directory on Apple silicon macOS with Python 3.12+.")
    rows = []
    for pin, cases in CASES.items():
        with tempfile.TemporaryDirectory(dir="/private/tmp") as directory:
            code = Path(directory)
            compare.prepare(Path(sys.argv[1]), pin, code)
            rows.extend(measure(code, pin, case) for case in cases)
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["client", "fixture", "traces", "metrics", "logs", "prompt_any_export",
                     "copilot_skill", "copilot_prompt", "opencode_prompt", "opencode_user"])
    writer.writerows(rows)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("OT03 Client exceeded 45 seconds. Check the sandbox and local receiver.")
    except (OSError, subprocess.CalledProcessError, tarfile.TarError, StopIteration):
        sys.exit("OT04 Could not prepare the test. Check the archives, OpenSSL and sandbox-exec.")
    except (ValueError, KeyError, TypeError, AttributeError):
        sys.exit("OT05 Trace comparison incomplete. Check the HTTP JSON protocol and span schema.")
    except Exception:
        sys.exit("OT06 Comparison stopped for an unknown reason. Verify the local runtime and fixtures.")
