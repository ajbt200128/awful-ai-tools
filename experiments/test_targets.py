import socket
import unittest

from targets import Receiver


class Targets(unittest.TestCase):
    def test_only_allowlisted_labels_leave_the_receiver(self):
        with Receiver() as server:
            for request in (b"CONNECT play.googleapis.com:443", b"CONNECT private.example:443",
                            b"CONNECT api.github.com:443?private", b"POST /v1/chat/completions",
                            b"GET /private", b"CONNECT"):
                with socket.create_connection(server.server_address, timeout=2) as client:
                    client.sendall(request + b" HTTP/1.1\r\nAuthorization: private\r\n\r\n")
                    server.handle_request()
                    self.assertTrue(client.recv(256).startswith(b"HTTP/1.1 403"))
            self.assertEqual(server.counts, {b"play.googleapis.com:443": 1, b"local model": 1, b"other": 4})


if __name__ == "__main__":
    unittest.main()
