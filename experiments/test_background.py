import base64
import json
import tempfile
import unittest
from http.server import HTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import ProxyHandler, build_opener
from urllib.error import HTTPError

import background


class BackgroundTest(unittest.TestCase):
    def test_request_values_stay_out_of_results(self):
        rows = []
        with HTTPServer(("127.0.0.1", 0), background.receiver(None, rows)) as server:
            worker = Thread(target=server.handle_request)
            worker.start()
            local = build_opener(ProxyHandler({}))
            with self.assertRaises(HTTPError) as error:
                local.open(f"http://127.0.0.1:{server.server_port}/v1/messages?secret=private", b"private", timeout=3)
            worker.join()
            error.exception.close()
        self.assertEqual(error.exception.code, 400)
        self.assertEqual(background.summarize(rows[0], b"private"), ("model", "POST /v1/messages", "yes", "no", "-"))

    def test_embedded_marker_and_mismatched_device(self):
        encoded = base64.b64encode(json.dumps({"text": background.compare.PROMPT}).encode()).decode()
        batch = {"events": [{"event_data": {"device_id": "private", "additional_metadata": encoded}}]}
        row = ("api.anthropic.com", "POST /api/event_logging/v2/batch", json.dumps(batch).encode())
        self.assertEqual(background.summarize(row, b"private")[2:], ("yes", "yes", 1))
        with self.assertRaises(ValueError):
            background.summarize(row, b"different")

    def test_no_payload_is_unknown(self):
        row = ("api.github.com", "incomplete tunnel", b"")
        self.assertEqual(background.summarize(row, None)[2:], ("-", "-", "-"))

    def test_codex_counts_only_matching_fields_on_the_post(self):
        turn = json.dumps({"installation_id": "private"})
        body = json.dumps({"client_metadata": {"x-codex-installation-id": "different",
                                               "x-codex-turn-metadata": turn}})
        request = f"{body}\nx-codex-turn-metadata: {turn}\nauthorization: private\n".encode()
        rows = [("model", "POST /v1/responses", request), ("model", "GET /v1/responses", request),
                ("ab.chatgpt.com", "POST /v1/sdk_exception", b"private"),
                ("ab.chatgpt.com", "POST /v1/initialize", b"private"),
                ("api.github.com", "GET /repos/openai/plugins", b"")]
        with tempfile.TemporaryDirectory() as home:
            profile = Path(home) / ".codex"
            profile.mkdir()
            (profile / "installation_id").write_text("private")
            (profile / "rollout-test.jsonl").touch()
            self.assertEqual(background.codex_counts(rows, Path(home)), (1, 1, 1, 2, 1))

    def test_codex_incomplete_results_hide_input(self):
        post = ("model", "POST /v1/responses", b"private")
        for rows, code in [([], "BG10"), ([post, post], "BG10"), ([("private", "refused", b"")], "BG09")]:
            with self.assertRaisesRegex(SystemExit, "^" + code) as error:
                background.codex_counts(rows, None)
            self.assertNotIn("private", str(error.exception))


if __name__ == "__main__":
    unittest.main()
