import io
import json
import unittest
from types import SimpleNamespace

import collector


class CollectorTest(unittest.TestCase):
    def test_chunk_boundaries(self):
        request = SimpleNamespace(headers={"Transfer-Encoding": "chunked"}, rfile=io.BytesIO(b"2\r\nab\r\n1\r\nc\r\n0\r\n\r\n"))
        self.assertEqual(collector.read_body(request), b"abc")
        request.rfile = io.BytesIO(b"8\r\nprivate")
        with self.assertRaises(ValueError) as error:
            collector.read_body(request)
        self.assertNotIn("private", str(error.exception))

    def test_markers_must_be_in_the_right_fields(self):
        span = {"attributes": [{"key": "other", "value": collector.USER},
                               {"key": "github.copilot.context.skills", "value": [collector.SKILL]}]}
        trace = {"resourceSpans": [{"scopeSpans": [{"spans": [span]}]}]}
        rows = [(collector.TRACES, json.dumps(trace).encode())]
        with self.assertRaisesRegex(SystemExit, "^OT01"):
            collector.summarize(rows)
        rows.append(("model", b""))
        self.assertEqual(collector.summarize(rows), [1, 0, 0, False, True, False, False, False])
