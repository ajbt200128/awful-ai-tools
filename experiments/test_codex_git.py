import json
import tempfile
import unittest
from pathlib import Path

import codex_git


def post(header, nested):
    body = {"input": codex_git.compare.PROMPT, "client_metadata": {
        "x-codex-installation-id": "fixture", "x-codex-turn-metadata": json.dumps(nested)}}
    request = json.dumps(body) + "\nx-codex-turn-metadata: " + json.dumps(header) + "\n"
    return [("model", "POST /v1/responses", request.encode())]


class GitMetadataTest(unittest.TestCase):
    def test_no_repo_does_not_match_missing_head(self):
        turn = {"installation_id": "fixture", "analytics_enabled": False}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            profile = root / "home/.codex"
            profile.mkdir(parents=True)
            (profile / "installation_id").write_text("fixture")
            result = codex_git.compare_post(post(turn, turn), root, None)
            self.assertEqual(result, (0, 0, 0, 0, False, 3, 0, 0))

    def test_missing_post_and_inconsistent_fields_stop_the_comparison(self):
        turn = {"installation_id": "private", "analytics_enabled": True}
        changed = dict(turn, workspaces={"work": {"has_changes": True}})
        for rows, code in [([], "GIT01"), (post(turn, changed), "GIT02")]:
            with self.assertRaisesRegex(SystemExit, "^" + code) as error:
                codex_git.compare_post(rows, Path("."), None)
            self.assertNotIn("private", str(error.exception))


if __name__ == "__main__":
    unittest.main()
