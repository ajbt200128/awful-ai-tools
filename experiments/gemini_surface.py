"""Compare only synthetic host-editor names on loopback Gemini requests."""
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
from email.parser import BytesParser
from pathlib import Path

import background
import compare

MARKER = "synthetic-surface-10727"


def measure(code, env_vars, control, expected, clearcut):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        rows = []

        def configure(env, endpoint):
            env.update(env_vars)
            return background.client("gemini-cli", code, root, control, env, endpoint)

        compare.capture(code, root, background.receiver(background.fixture(root), rows), configure)
    models = [body for host, route, body in rows if host == "model" and route.startswith("POST ")]
    logs = [body for host, route, body in rows if host == "play.googleapis.com" and route == "POST /log"]
    if len(models) != 1 or len(rows) != len(models) + len(logs):
        sys.exit("GS01 Expected one model POST and only completed log requests. Check the proxy and pinned routes.")
    headers = BytesParser().parsebytes(models[0].split(b"\n", 1)[1])
    if f"; {expected})" not in headers.get("User-Agent", ""):
        sys.exit("GS02 Expected editor absent from User-Agent. Check the pinned Gemini header format.")
    events = [json.loads(entry["source_extension_json"]) for body in logs for batch in json.loads(body)
              for group in batch["log_event"] for entry in group]
    surfaces = [field["value"] for event in events for group in event["event_metadata"]
                for field in group if field["gemini_cli_key"] == 39]
    if (control == "default" and (len(events) != 3 or surfaces != [clearcut] * 3)) or (control != "default" and logs):
        sys.exit("GS03 Unexpected event count or editor label. Check the Clearcut schema and settings.")
    if any(MARKER.encode() in body for _, _, body in rows):
        sys.exit("GS04 Found a synthetic marker. Check the model and log formats.")
    print(expected, control, clearcut if surfaces else "-", len(events), len(logs), flush=True)


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("node"):
        sys.exit("GS05 Supply the archive directory on Apple silicon macOS with Node 24 and Python 3.12+.")
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        code = Path(folder)
        compare.prepare(Path(sys.argv[1]), "gemini-cli", code)
        print("model_user_agent control clearcut_key_39 events log_posts")
        for control in compare.CONTROLS:
            measure(code, {"TERM_PROGRAM": "vscode", "CURSOR_TRACE_ID": MARKER}, control, "cursor", "cursor")
        measure(code, {"CURSOR_TRACE_ID": MARKER}, "default", "cursor", "SURFACE_NOT_SET")
        for key, name in [("__COG_BASHRC_SOURCED", "devin"), ("REPLIT_USER", "replit")]:
            measure(code, {"TERM_PROGRAM": "vscode", key: MARKER}, "default", name, name)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("GS06 Client exceeded 45 seconds. Check Node and the local sandbox.")
    except (OSError, subprocess.CalledProcessError, tarfile.TarError, StopIteration):
        sys.exit("GS07 Could not prepare or read the test files. Check the archive, OpenSSL and profile fixture.")
    except Exception:
        sys.exit("GS08 Comparison stopped for an unknown reason. Verify the local runtime and fixture.")
