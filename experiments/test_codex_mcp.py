import unittest

import codex_mcp


class ToolTest(unittest.TestCase):
    def test_only_empty_ping_counts(self):
        calls = []
        meta = {codex_mcp.TURN: {"session_id": "test"}}
        params = {"name": "ping", "arguments": {}, "_meta": meta}
        for change in ({"name": "other"}, {"arguments": {"unexpected": "private"}}):
            with self.assertRaises(ValueError) as error:
                codex_mcp.tool_reply({"method": "tools/call", "params": params | change}, calls)
            self.assertNotIn("private", str(error.exception))
        self.assertEqual(calls, [])
        codex_mcp.tool_reply({"method": "tools/call", "params": params}, calls)
        self.assertEqual(calls, [meta[codex_mcp.TURN]])
