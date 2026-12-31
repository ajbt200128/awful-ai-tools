"""Compare synthetic terminal labels and file markers on Codex CLI loopback requests."""
import os
import shutil
import subprocess
import sys
import tarfile
from concurrent.futures import ThreadPoolExecutor
from email.parser import BytesParser
from pathlib import Path
from tempfile import TemporaryDirectory

import background
import codex_git
import compare

VERSION = "3.37.9"
HISTORY = "synthetic-prompt-10727"
UNTRACKED = "untracked-control-10727"
IGNORED = "ignored-control-10727"
HINT = "Cursor-fixture-10727"


def measure(code, context, cert, control, terminal):
    with TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        shutil.copyfile(cert, root / "ca.crt")

        def configure(env, endpoint):
            work = root / "work"
            codex_git.checkout(work, "default")
            (work / "untracked.txt").write_text(UNTRACKED)
            (work / ".gitignore").write_text("ignored.txt\n")
            (work / "ignored.txt").write_text(IGNORED)
            claude = root / "home/.claude"
            claude.mkdir()
            (claude / "history.jsonl").write_text(
                '{"display":"' + HISTORY + '","project":"fixture","timestamp":2000}\n')
            env.update(TERM_PROGRAM=terminal, TERM_PROGRAM_VERSION=VERSION,
                       VSCODE_GIT_ASKPASS_NODE="/Applications/" + HINT)
            return background.client("codex-cli", code, root, control, env, endpoint)

        rows = []
        compare.capture(code, root, background.receiver(context, rows), configure)
    if any(route in ("refused", "incomplete tunnel") for _, route, _ in rows):
        sys.exit("CTX08 Incomplete proxy capture. Check the local certificate and route list.")
    posts = [body for host, route, body in rows if host == "model" and route == "POST /v1/responses"]
    if len(posts) != 1 or compare.PROMPT.encode() not in posts[0]:
        sys.exit("CTX01 Expected one synthetic model POST. Check the sandbox and receiver.")
    headers = BytesParser().parsebytes(posts[0].partition(b"\n")[2])
    if f"{terminal}/{VERSION}" not in headers.get("User-Agent", ""):
        sys.exit("CTX02 Missing terminal token. Check the pinned User-Agent builder.")
    markers = (codex_git.MARKER, UNTRACKED, IGNORED, HISTORY, HINT)
    if any(marker.encode() in body for marker in markers for _, _, body in rows):
        sys.exit("CTX03 A control marker appeared. Recheck field scope before citing.")
    return control, terminal, len(rows)


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("git"):
        sys.exit("CTX04 Supply the archive directory on Apple silicon macOS with Git and Python 3.12+.")
    with TemporaryDirectory(dir="/private/tmp") as folder, TemporaryDirectory() as scratch:
        code = Path(folder)
        compare.prepare(Path(sys.argv[1]), "codex-cli", code)
        context = background.fixture(Path(scratch))
        with ThreadPoolExecutor(3) as pool:
            runs = [pool.submit(measure, code, context, Path(scratch) / "ca.crt", control, terminal)
                    for control in compare.CONTROLS for terminal in ("Cursor", "vscode")]
            print("control terminal requests")
            for run in runs:
                print(*run.result())


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("CTX05 Client exceeded 45 seconds. Check the sandbox and local runtime.")
    except (OSError, subprocess.CalledProcessError, tarfile.TarError):
        sys.exit("CTX06 Fixture setup incomplete. Check the archive, Git, OpenSSL and temporary directory.")
    except Exception:
        sys.exit("CTX07 Comparison interrupted for an unknown reason. Check the runtime and fixture revision.")
