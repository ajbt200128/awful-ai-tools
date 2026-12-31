import unittest

import gemini_id


class IdentifierTest(unittest.TestCase):
    def test_header_and_body_checked_independently(self):
        seed = gemini_id.SEED.encode()
        route = ("model", "POST /model")
        other = b"{}\nx-unrelated: " + seed
        self.assertEqual(gemini_id.counts([(*route, other)])[:4], [False, False, True, False])
        self.assertEqual(gemini_id.counts([(*route, seed + b"\n")])[:4], [False, False, False, True])

    def test_incomplete_tunnel_cannot_count_as_opt_out(self):
        rows = [("model", "POST /model", b"{}\n"), ("play.googleapis.com", "incomplete tunnel", b"private")]
        with self.assertRaisesRegex(SystemExit, "^GEM01") as error:
            gemini_id.counts(rows)
        self.assertNotIn("private", str(error.exception))
