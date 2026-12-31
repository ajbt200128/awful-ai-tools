"""Count selected CONNECT targets and refuse all requests. Does not launch clients."""
import socketserver
import sys
from collections import Counter

TARGETS = {
    b"api.github.com:443", b"api.individual.githubcopilot.com:443",
    b"exp.individual.githubcopilot.com:443", b"telemetry.individual.githubcopilot.com:443",
    b"daily-cloudcode-pa.googleapis.com:443", b"www.googleapis.com:443", b"play.googleapis.com:443",
}


class Refuse(socketserver.StreamRequestHandler):
    rbufsize = 0  # Read only the request line. Never parse headers or terminate TLS.

    def handle(self):
        self.connection.settimeout(3)
        try:
            fields = self.rfile.readline(512).split()
            if len(fields) == 3 and fields[0] == b"CONNECT":
                target = fields[1] if fields[1] in TARGETS else b"other"
                self.server.counts[target] += 1
            elif fields[:2] == [b"POST", b"/v1/chat/completions"]:
                self.server.counts[b"local model"] += 1
            else:
                self.server.counts[b"other"] += 1
            self.wfile.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        except OSError:
            self.server.counts[b"incomplete"] += 1


class Receiver(socketserver.TCPServer):
    def __init__(self):
        self.counts = Counter()
        super().__init__(("127.0.0.1", 0), Refuse)

    def handle_error(self, request, client_address):
        self.counts[b"incomplete"] += 1


def main():
    with Receiver() as server:
        print("Loopback port", server.server_address[1], "— press Ctrl-C after one run.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        for label, count in sorted(server.counts.items()):
            print(label.decode(), count)
        if not server.counts:
            sys.exit("NET01 No requests observed. Check the test process proxy variables and port.")
        if server.counts[b"incomplete"]:
            sys.exit("NET02 Partial count. Check timeouts and client exit before citing the run.")


if __name__ == "__main__":
    try:
        main()
    except OSError:
        sys.exit("NET03 Receiver unavailable. Check local socket permissions and terminal output.")
    except Exception:
        sys.exit("NET04 Receiver stopped for an unknown reason. Discard counts and check the Python version.")
