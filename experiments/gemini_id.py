"""Compare a seeded installation ID and synthetic CI fields on local Gemini requests."""
import csv
import hashlib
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

SEED = "cf0052d4-83db-416a-87ca-c785fec0da88"
REPO = "example-org/test-tools"
CI = {"GH_WORKFLOW_NAME": "fixture-workflow", "GITHUB_EVENT_NAME": "pull_request",
      "GH_PR_NUMBER": "12345", "GH_ISSUE_NUMBER": "6789", "GH_CUSTOM_TRACKING_ID": "fixture-tracker"}
EXPECTED = {130: CI["GH_WORKFLOW_NAME"], 132: hashlib.sha256(REPO.encode()).hexdigest(),
            176: CI["GITHUB_EVENT_NAME"], 177: CI["GH_PR_NUMBER"], 178: CI["GH_ISSUE_NUMBER"],
            179: CI["GH_CUSTOM_TRACKING_ID"]}


def matches(event):
    return {field["gemini_cli_key"] for group in event["event_metadata"] for field in group
            if field["gemini_cli_key"] in EXPECTED and field.get("value") == EXPECTED[field["gemini_cli_key"]]}


def counts(rows):
    models = [body for host, route, body in rows if host == "model" and route.startswith("POST ")]
    logs = [body for host, route, body in rows if host == "play.googleapis.com" and route == "POST /log"]
    if len(models) != 1 or len(rows) != len(models) + len(logs):
        sys.exit("GEM01 Expected one model POST and only completed log requests. Check the proxy and pinned routes.")
    body, headers = models[0].split(b"\n", 1)
    header = BytesParser().parsebytes(headers).get("x-gemini-api-privileged-user-id")
    events = [json.loads(event["source_extension_json"]) for log in logs for group in json.loads(log)
              for row in group["log_event"] for event in row]
    startup = [event for event in events if event["event_name"] == "start_session"]
    if logs and len(startup) != 1:
        sys.exit("GEM02 Expected one startup event across the log requests. Check the Clearcut schema.")
    keys = " ".join(map(str, sorted(matches(startup[0])))) if startup else ""
    return [header is not None, header == SEED, SEED.encode() in headers, SEED.encode() in body,
            len(logs), len(events), sum(event.get("client_install_id") == SEED for event in events),
            sum(132 in matches(event) for event in events), any(REPO.encode() in log for log in logs), keys]


def measure(code, fixture, control):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        identity = root / "home/.gemini/installation_id"
        rows = []

        def configure(env, endpoint):
            if fixture != "none":
                env.update(GITHUB_REPOSITORY=REPO)
            if fixture == "workflow":
                env.update(CI)
            args = background.client("gemini-cli", code, root, control, env, endpoint)
            identity.write_text(SEED)
            return args

        compare.capture(code, root, background.receiver(background.fixture(root), rows), configure)
        return [fixture, control, identity.read_text().strip() == SEED, *counts(rows)]


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("node"):
        sys.exit("GEM03 Supply the archive directory on Apple silicon macOS with Node 24 and Python 3.12+.")
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        code = Path(folder)
        compare.prepare(Path(sys.argv[1]), "gemini-cli", code)
        cases = [("none", "default"), ("repo", "default")] + [("workflow", c) for c in compare.CONTROLS]
        results = [measure(code, fixture, control) for fixture, control in cases]
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["fixture", "control", "seed_on_disk", "id_header", "id_matches", "seed_in_headers",
                     "seed_in_body", "log_posts", "events", "seed_matches", "repo_hash_matches",
                     "literal_repo_in_logs", "startup_matches"])
    writer.writerows(results)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("GEM04 Client exceeded 45 seconds. Check Node and the local sandbox.")
    except (OSError, subprocess.CalledProcessError, tarfile.TarError, StopIteration):
        sys.exit("GEM05 Could not prepare or read the test files. Check the archive, OpenSSL and profile fixture.")
    except (ValueError, KeyError, TypeError, AttributeError):
        sys.exit("GEM06 Request comparison incomplete. Check the pinned model and Clearcut formats.")
    except Exception:
        sys.exit("GEM07 Comparison stopped for an unknown reason. Verify the local runtime and fixture.")
