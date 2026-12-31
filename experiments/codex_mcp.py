"""Local Codex Responses and MCP fixtures. Compare fields without recording requests."""
import csv
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import codex_git
import compare

TURN = "x-codex-turn-metadata"
PING = {"name": "ping", "description": "Return OK.", "inputSchema": {"type": "object", "properties": {}},
        "annotations": {"readOnlyHint": True}}


def tool_reply(request, calls):
    method = request.get("method")
    if method == "initialize":
        return {"protocolVersion": request["params"]["protocolVersion"], "capabilities": {"tools": {}},
                "serverInfo": {"name": "lab", "version": "1"}}
    if method == "tools/list":
        return {"tools": [PING]}
    if method == "tools/call":
        params = request["params"]
        if params["name"] != "ping" or params["arguments"] != {}:
            raise ValueError
        calls.append(params["_meta"][TURN])
        return {"content": [{"type": "text", "text": "OK"}]}
    return {}


def receiver(models, calls):
    class Receiver(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            self.send_error(405 if self.path == "/mcp" else 426)

        def send_body(self, kind, body):
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/mcp":
                if "id" not in data:
                    self.send_response(202)
                    self.end_headers()
                    return
                result = tool_reply(data, calls)
                reply = {"jsonrpc": "2.0", "id": data["id"], "result": result}
                return self.send_body("application/json", json.dumps(reply).encode())
            if self.path != "/v1/responses" or models:
                self.send_error(400)
                return
            models.append(json.loads(data["client_metadata"][TURN]))
            item = {"type": "function_call", "call_id": "test-call", "namespace": "mcp__lab",
                    "name": "ping", "arguments": "{}"}
            events = [{"type": "response.created", "response": {"id": "resp-1"}},
                      {"type": "response.output_item.done", "item": item},
                      {"type": "response.completed", "response": {"id": "resp-1"}}]
            self.send_body("text/event-stream", "".join("data: " + json.dumps(e) + "\n\n" for e in events).encode())

    return Receiver


def measure(code, control, case):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as directory:
        root = Path(directory)
        home = root / "home"
        models, calls = [], []
        head = None

        def configure(env, endpoint):
            nonlocal head
            head = codex_git.checkout(root / "work", case)
            env.update(PATH=str(Path(shutil.which("git")).resolve().parent) + ":" + env["PATH"], GIT_CONFIG_NOSYSTEM="1")
            args = compare.command("codex-cli", code / "package", home, control, endpoint, env)
            (home / ".codex/config.toml").write_text(f'[mcp_servers.lab]\nurl="{endpoint}/mcp"\n')
            return args

        compare.capture(code, root, receiver(models, calls), configure)
        if len(models) != 1 or len(calls) != 1:
            sys.exit("MCP01 Expected one model turn and one ping. Check the pinned tool namespace and sandbox.")
        model, tool = models[0], calls[0]
        workspace = tool.get("workspaces", {}).get(str(root / "work"), {})
        return [control, case, bool(workspace), workspace.get("associated_remote_urls", {}).get("origin") == codex_git.ORIGIN,
                head is not None and workspace.get("latest_git_commit_hash") == head,
                workspace.get("has_changes") is True, bool(model.get("session_id")) and model["session_id"] == tool.get("session_id"),
                "installation_id" in tool, "analytics_enabled" in tool]


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or os.uname().machine != "arm64" or not shutil.which("git"):
        sys.exit("MCP02 Supply an archive directory on Apple silicon macOS with Git and Python 3.12+.")
    with tempfile.TemporaryDirectory(dir="/private/tmp") as directory:
        code = Path(directory)
        compare.prepare(Path(sys.argv[1]), "codex-cli", code)
        cases = [(control, "git") for control in compare.CONTROLS] + [("strict", "no-origin"), ("strict", "no-git")]
        rows = [measure(code, control, case) for control, case in cases]
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow("control,fixture,root,origin,head,dirty,session_match,installation_field,analytics_field".split(","))
    writer.writerows(rows)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("MCP03 Client exceeded 45 seconds. Check the local runtime and sandbox.")
    except (OSError, subprocess.CalledProcessError, tarfile.TarError, StopIteration):
        sys.exit("MCP04 Could not prepare the local test. Check the archive name, Git and sandbox-exec.")
    except (ValueError, KeyError, TypeError, AttributeError):
        sys.exit("MCP05 Turn comparison unavailable. Check the pinned Responses and MCP formats.")
    except Exception:
        sys.exit("MCP06 Test incomplete for an unknown reason. Check the fixture and runtime before repeating.")
