"""Local endpoints for the background requests. No connections upstream."""
import base64
import csv
import gzip
import json
import os
import shutil
import ssl
import subprocess
import sys
import tarfile
import tempfile
from collections import Counter
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

import compare

ROUTES = {
    "api.anthropic.com": ("POST /api/eval/<sdk>", "GET /api/directory/server-urls", "POST /api/event_logging/v2/batch"),
    "ab.chatgpt.com": ("POST /v1/initialize", "POST /v1/rgstr", "POST /v1/sdk_exception"),
    "github.com": ("GET /openai/plugins.git/info/refs",),
    "api.github.com": ("GET /repos/openai/plugins",),
    "chatgpt.com": ("GET /backend-api/plugins/export/curated",),
    "play.googleapis.com": ("POST /log",),
    "models.opencode.ai": ("GET /api.json",),
    "registry.npmjs.org": ("GET /@opencode-ai%2fplugin",),
    "model": ("GET /v1/responses", "POST /v1/responses", "POST /v1/messages", "POST /v1/chat/completions",
              "POST /v1beta/models/gemini-2.5-flash:streamGenerateContent"),
}


def fixture(folder, hosts=ROUTES):
    def openssl(*args):
        subprocess.run(["/usr/bin/openssl", *args], cwd=folder, check=True, capture_output=True)

    names = ",".join("DNS:" + host for host in hosts if host != "model")
    (folder / "ext").write_text(f"basicConstraints=critical,CA:FALSE\nsubjectAltName={names}\n"
                                "keyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n")
    request = ("req", "-newkey", "rsa:2048", "-nodes")
    openssl(*request, "-subj", "/CN=disposable-fixture", "-x509", "-days", "1", "-out", "ca.crt", "-keyout", "ca.key",
            "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign")
    openssl(*request, "-subj", "/CN=localhost", "-new", "-out", "server.csr", "-keyout", "server.key")
    openssl("x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-set_serial", "1",
            "-extfile", "ext", "-days", "1", "-out", "server.crt")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(folder / "server.crt", folder / "server.key")
    context.set_alpn_protocols(["http/1.1"])
    return context


def client(pin, code, root, control, env, endpoint):
    for name in ("http_proxy", "https_proxy", "no_proxy"):
        env[name] = env[name.upper()] = "localhost,127.0.0.1" if name == "no_proxy" else endpoint
    for name in ("SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS", "GIT_SSL_CAINFO", "CODEX_CA_CERTIFICATE",
                 "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE"):
        env[name] = str(root / "ca.crt")
    package = code / "package"
    if pin == "codex-cli":
        git = shutil.which("git")
        if not git:
            sys.exit("BG08 Plugin comparison requires Git. Check the executable search path.")
        env.update(PATH=str(Path(git).resolve().parent) + ":" + env["PATH"], GIT_CONFIG_NOSYSTEM="1")
    if pin == "opencode-cli":
        options = {"baseURL": endpoint + "/v1", "apiKey": compare.KEY}
        env.update(OPENAI_API_KEY=compare.KEY,
                   OPENCODE_CONFIG_CONTENT=json.dumps({"provider": {"openai": {"options": options}}}))
        if control == "strict":
            env.update(OPENCODE_DISABLE_MODELS_FETCH="1", OPENCODE_DISABLE_AUTOUPDATE="1",
                       OPENCODE_DISABLE_DEFAULT_PLUGINS="1")
        return [package / "bin/opencode", "run", "-m", "openai/gpt-5.4", compare.PROMPT]
    if pin == "copilot-cli":
        env.update(COPILOT_PROVIDER_BASE_URL=endpoint + "/v1", COPILOT_PROVIDER_API_KEY=compare.KEY,
                   COPILOT_PROVIDER_TYPE="openai", COPILOT_PROVIDER_MODEL_ID="gpt-5.4")
        if control == "strict":
            env["COPILOT_OFFLINE"] = "true"
        return [package / "copilot", "-p", compare.PROMPT, "--model", "gpt-5.4"]
    return compare.command(pin, package, root / "home", control, endpoint, env)


def receiver(context, rows):
    class Receiver(BaseHTTPRequestHandler):
        host = "model"
        timeout = 8

        def log_message(self, *args):
            pass

        def do_CONNECT(self):
            self.close_connection = True
            host, _, port = self.path.partition(":")
            if self.host != "model" or host not in ROUTES or host == "model" or port != "443":
                rows.append(("other", "refused", b""))
                self.send_error(403)
                return
            self.send_response_only(200, "Connection Established")
            self.end_headers()

            class Inside(Receiver):
                pass

            Inside.host = host
            try:
                with context.wrap_socket(self.connection, server_side=True) as local:
                    Inside(local, self.client_address, self.server)
            except OSError:
                rows.append((host, "incomplete tunnel", b""))

        def receive(self):
            path = urlsplit(self.path).path
            if path.startswith("/api/eval/"):
                path = "/api/eval/<sdk>"
            route = self.command + " " + path
            if route not in ROUTES[self.host] or "Transfer-Encoding" in self.headers:
                raise ValueError
            size = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(size)
            if len(body) != size:
                raise ValueError
            if body.startswith(b"\x1f\x8b"):
                body = gzip.decompress(body)
            if self.host == "model" and self.command == "GET" and self.headers.get("Upgrade", "").lower() != "websocket":
                raise ValueError
            if self.host == "model":
                body += b"\n" + self.headers.as_bytes()
            rows.append((self.host, route, body))
            self.send_error(426 if "Upgrade" in self.headers else 400)

        do_GET = do_POST = receive

    return Receiver


def profile(pin, home, control):
    if pin == "claude-code":
        return json.loads((home / ".claude.json").read_text())["userID"].encode()
    if pin == "gemini-cli" and control != "default" and not (home / ".gemini/installation_id").exists():
        return None
    if pin in ("gemini-cli", "codex-cli"):
        return (home / ("." + pin.split("-")[0]) / "installation_id").read_bytes().strip()
    return None


def summarize(row, identity):
    host, route, body = row
    if not body:
        return host, route, "-", "-", "-"
    matched = "-" if identity is None else "yes" if identity in body else "no"
    count = "-"
    if route.endswith("/batch"):
        events = [item["event_data"] for item in json.loads(body)["events"]]
        count = len(events)
        for event in events:
            if event["device_id"].encode() != identity:
                raise ValueError
            for key in ("process", "additional_metadata"):
                if event.get(key):
                    decoded = base64.b64decode(event[key], validate=True)
                    json.loads(decoded)
                    body += decoded
    if route == "POST /v1/rgstr":
        count = len(json.loads(body)["events"])
    return host, route, matched, "yes" if compare.PROMPT.encode() in body else "no", count


NO_GATES = ("-c", "features.statsig_gates=false")
NO_PLUGINS = ("-c", "features.plugins=false")
CODEX_CASES = {
    "default": ("default", ()),
    "ephemeral": ("default", ("--ephemeral",)),
    "off": ("off", ()),
    "off-no-gates": ("off", NO_GATES),
    "off-no-plugins": ("off", NO_PLUGINS),
    "off-neither": ("off", NO_GATES + NO_PLUGINS),
    "strict": ("strict", ()),
}


def codex_counts(rows, home):
    from email.parser import BytesParser

    reports = checks = plugins = 0
    posts = []
    for host, route, body in rows:
        if route in ("POST /v1/rgstr", "POST /v1/sdk_exception"):
            reports += 1
        elif route == "POST /v1/initialize":
            checks += 1
        elif "/plugins" in route:
            plugins += 1
        elif host == "model" and route == "POST /v1/responses":
            posts.append(body)
        elif host != "model" or route != "GET /v1/responses":
            sys.exit("BG09 Unclassified connection. Check the proxy routes and TLS setup before counting.")
    if len(posts) != 1:
        sys.exit("BG10 Expected one Codex POST. Check the local receiver and retry count before comparing.")
    # The receiver appends the request headers after the compact JSON body.
    body, _, headers = posts[0].partition(b"\n")
    ids = compare.request_ids("codex-cli", json.loads(body), BytesParser().parsebytes(headers))
    matches = compare.compare_ids("codex-cli", home, ids).count("match")
    rollouts = sum(1 for _ in (home / ".codex").rglob("rollout-*.jsonl"))
    return reports, checks, plugins, matches, rollouts


def measure(pin, code, control, cert, context, *, codex_case=None):
    rows = []
    with tempfile.TemporaryDirectory(dir="/private/tmp") as scratch:
        root = Path(scratch)
        shutil.copyfile(cert, root / "ca.crt")

        def configure(env, endpoint):
            args = client(pin, code, root, control, env, endpoint)
            if codex_case:
                args[-1:-1] = CODEX_CASES[codex_case][1]
            return args

        compare.capture(code, root, receiver(context, rows), configure)
        identity = profile(pin, root / "home", control)
        if identity == b"" or not any(host == "model" and compare.PROMPT.encode() in body for host, _, body in rows):
            sys.exit("BG01 Missing baseline. Check profile storage and the pinned model request before comparing.")
        if codex_case:
            return [codex_case, *codex_counts(rows, root / "home")]
        counts = Counter(summarize(row, identity) for row in rows)
        return [[pin, control, *key, counts[key]] for key in sorted(counts)]


def codex_controls(folder, context):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as code:
        compare.prepare(Path(sys.argv[1]), "codex-cli", Path(code))
        rows = [measure("codex-cli", Path(code), control, folder / "ca.crt", context, codex_case=case)
                for case, (control, _) in CODEX_CASES.items()]
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["run", "reports", "checks", "plugins", "id_matches", "rollout_files"])
    writer.writerows(rows)


def main():
    if len(sys.argv) < 2 or sys.argv[2:] not in ([], ["--codex-controls"]) or sys.platform != "darwin" or os.uname().machine != "arm64":
        sys.exit("BG02 Supply an archive directory and optional --codex-controls on Apple silicon macOS with Git and Python 3.12+. The full survey also needs Node 24.")
    output = []
    with tempfile.TemporaryDirectory() as scratch:
        folder = Path(scratch)
        context = fixture(folder)
        if sys.argv[2:]:
            return codex_controls(folder, context)
        for pin in [*compare.CLIENTS, "opencode-cli", "copilot-cli"]:
            with tempfile.TemporaryDirectory(dir="/private/tmp") as code:
                compare.prepare(Path(sys.argv[1]), pin, Path(code))
                controls = compare.CONTROLS if pin in compare.CLIENTS else ["default", "strict"]
                for control in controls:
                    output.extend(measure(pin, Path(code), control, folder / "ca.crt", context))
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow("pin,control,host,route,profile_id,prompt_marker,events,requests".split(","))
    writer.writerows(output)


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("BG03 Client exceeded 45 seconds. Check the sandbox and local runtime.")
    except (subprocess.CalledProcessError, ssl.SSLError):
        sys.exit("BG04 Local TLS setup failed. Check macOS OpenSSL support and the test certificate format.")
    except (OSError, tarfile.TarError, StopIteration):
        sys.exit("BG05 Cannot read archives or run a dependency. Check filenames, Git, Node and sandbox-exec.")
    except (ValueError, KeyError, TypeError):
        sys.exit("BG06 Unrecognized request or profile. Check the pinned encodings and fields before publishing.")
    except Exception:
        sys.exit("BG07 Capture incomplete for an unknown reason. Check the documented environment before repeating.")
