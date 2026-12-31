"""Compare synthetic Git fields in both Codex turn metadata copies on a local POST."""
import csv
import json
import os
import shutil
import ssl
import subprocess
import sys
import tarfile
import tempfile
from concurrent.futures import ThreadPoolExecutor
from email.parser import BytesParser
from pathlib import Path

import background
import compare

ORIGIN = "https://example.invalid/fixture/codex-remote.git"
MARKER = "synthetic-dirty-content-10727"
HISTORY = ("-c", 'history.persistence="none"')
MARKERS = ("-c", "project_root_markers=[]")
TOOLS = ("-c", "features.tool_registry.turn_metadata_includes_tool_info=false")
READ_ONLY = ("--sandbox", "read-only")
CASES = {
    **background.CODEX_CASES,
    "analytics-on": ("default", ("-c", "analytics.enabled=true")),
    "no-skip": ("default", ()),
    "history": ("default", HISTORY),
    "markers": ("default", MARKERS),
    "no-tools": ("default", TOOLS),
    "read-only": ("default", READ_ONLY),
    "strict-plus": ("strict", HISTORY + MARKERS + TOOLS + READ_ONLY),
    "no-origin": ("strict", ()),
    "no-git": ("strict", ()),
}


def checkout(work, case):
    env = dict(GIT_CONFIG_NOSYSTEM="1", HOME=str(work.parent / "home"), PATH="/usr/bin:/bin")

    def git(*args):
        command = [shutil.which("git"), "-c", "user.name=Test", "-c", "user.email=fixture@example.invalid"]
        return subprocess.check_output(command + list(args), cwd=work, env=env, stderr=subprocess.DEVNULL)

    file = work / "fixture.txt"
    head = None
    if case != "no-git":
        git("init", "-q")
        file.write_text("initial\n")
        git("add", file.name)
        git("commit", "-qm", "test")
        head = git("rev-parse", "HEAD").decode().strip()
        if case != "no-origin":
            git("remote", "add", "origin", ORIGIN)
    file.write_text(MARKER + "\n")
    return head


def fields(container, work, head):
    turn = json.loads(container["x-codex-turn-metadata"])
    workspaces = turn.get("workspaces", {})
    item = workspaces.get(str(work), {})
    analytics = turn["analytics_enabled"]
    if type(analytics) is not bool:
        raise ValueError
    return (int(str(work) in workspaces), int(item.get("associated_remote_urls", {}).get("origin") == ORIGIN),
            int(head is not None and item.get("latest_git_commit_hash") == head),
            int(item.get("has_changes") is True), analytics)


def compare_post(rows, root, head):
    posts = [request for host, route, request in rows if host == "model" and route == "POST /v1/responses"]
    if len(posts) != 1 or compare.PROMPT.encode() not in posts[0]:
        sys.exit("GIT01 Expected one marked POST. Check sandbox access and the local response format.")
    body, _, raw = posts[0].partition(b"\n")
    headers = BytesParser().parsebytes(raw)
    request = json.loads(body)
    work = root / "work"
    matches = fields(headers, work, head)
    if matches != fields(request["client_metadata"], work, head):
        sys.exit("GIT02 Turn fields differ between header and body. Compare both copies before citing.")
    ids = compare.request_ids("codex-cli", request, headers)
    count = compare.compare_ids("codex-cli", root / "home", ids).count("match")
    return (*matches, count, int(str(work).encode() in body), int(MARKER.encode() in body))


def measure(code, cert, context, case, repeat):
    control, extra = CASES[case]
    with tempfile.TemporaryDirectory(dir="/private/tmp") as scratch:
        root = Path(scratch)
        shutil.copyfile(cert, root / "ca.crt")
        head = None

        def configure(env, endpoint):
            nonlocal head
            head = checkout(root / "work", case)
            args = background.client("codex-cli", code, root, control, env, endpoint)
            if case == "no-skip":
                args.remove("--skip-git-repo-check")
            args[-1:-1] = extra
            return args

        rows = []
        compare.capture(code, root, background.receiver(context, rows), configure)
        return [case, repeat, *compare_post(rows, root, head)]


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("git"):
        sys.exit("GIT03 Supply one archive directory on Apple silicon macOS with Git and Python 3.12+.")
    with tempfile.TemporaryDirectory(dir="/private/tmp") as code, tempfile.TemporaryDirectory() as scratch:
        compare.prepare(Path(sys.argv[1]), "codex-cli", Path(code))
        context = background.fixture(Path(scratch))
        with ThreadPoolExecutor(4) as pool:
            runs = [pool.submit(measure, Path(code), Path(scratch) / "ca.crt", context, case, repeat)
                    for repeat in (1, 2) for case in CASES]
            rows = [run.result() for run in runs]
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow("run,repeat,root,origin,head,dirty,analytics_enabled,id_matches,path_in_body,marker_in_body".split(","))
    writer.writerows(rows)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("GIT04 Client exceeded 45 seconds. Check the local runtime and sandbox.")
    except (ssl.SSLError, subprocess.CalledProcessError):
        sys.exit("GIT05 Fixture setup incomplete. Check Git and macOS OpenSSL support.")
    except (OSError, tarfile.TarError, StopIteration):
        sys.exit("GIT06 Could not load a local dependency. Check the pinned archive and sandbox-exec.")
    except (ValueError, TypeError, KeyError, AttributeError):
        sys.exit("GIT07 Could not decode turn fields. Check the pinned request and profile schema.")
    except Exception:
        sys.exit("GIT08 Comparison incomplete for an unknown reason. Verify the fixture and runtime before repeating.")
