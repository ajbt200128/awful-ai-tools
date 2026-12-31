"""Compare the pinned Copilot API library's own HTTP transport on loopback only."""
import hashlib
import shutil
import subprocess
import sys
import tarfile
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import compare

CLIENT = """
import {createHash} from 'node:crypto'
import {CAPIClient, RequestType} from './package/dist/index.js'
const base = process.argv[1]
const client = new CAPIClient({
  name: 'fixture', version: '0', buildType: 'prod', vscodeVersion: '1.151.1',
  machineId: createHash('sha256').update('02:00:00:00:00:01').digest('hex'),
  deviceId: 'fixture-device', sessionId: 'fixture-session'
})
client.updateDomains({sku: 'fixture', endpoints: {api: base, telemetry: base}})
for (const type of [RequestType.ChatResponses, RequestType.Telemetry]) {
  await client.makeRequest({method: 'POST', json: {}, callSite: 'NO_FETCH_TELEMETRY'}, {type})
}
"""


def main():
    if len(sys.argv) != 2 or sys.platform != "darwin" or not shutil.which("node"):
        sys.exit("CAP01 Supply the archive directory on macOS with Node 24 and Python 3.12+.")
    results = []
    mac = "02:00:00:00:00:01"
    expected = hashlib.sha256(mac.encode()).hexdigest()

    class Receiver(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            results.append((self.path, self.headers.get("VScode-MachineId") == expected,
                            self.headers.get("Editor-Device-Id") == "fixture-device",
                            self.headers.get("VScode-SessionId") == "fixture-session",
                            mac in self.headers.as_string() or mac.encode() in body))
            self.send_response(204)
            self.end_headers()

    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        root = Path(folder)
        code = root / "work"

        def configure(env, endpoint):
            compare.prepare(Path(sys.argv[1]), "copilot-api", code)
            return [Path(shutil.which("node")).resolve(), "--input-type=module", "-e", CLIENT, endpoint]

        compare.capture(code, root, Receiver, configure)
    if [row[0] for row in results] != ["/responses", "/telemetry"]:
        sys.exit("CAP02 Expected one chat and one control POST. Verify the pinned API routes and Node runtime.")
    print("route mac_hash device session raw_mac")
    for label, row in zip(("ChatResponses", "Telemetry"), results):
        print(label, *row[1:])


if __name__ == "__main__":
    try:
        main()
    except subprocess.TimeoutExpired:
        sys.exit("CAP03 Client exceeded 45 seconds. Check the local runtime and sandbox.")
    except (OSError, tarfile.TarError, StopIteration):
        sys.exit("CAP04 Could not prepare the API library. Check the archive, release ledger and sandbox-exec.")
    except Exception:
        sys.exit("CAP05 Comparison incomplete for an unknown reason. Check the local test fixture and runtime.")
