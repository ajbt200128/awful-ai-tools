from pathlib import Path
import subprocess
import unittest


class Sift(unittest.TestCase):
    def test_rejects_unpinned_input_without_echoing_it(self):
        script = Path(__file__).with_name("sift.mjs")
        for raw in (b"", b"private=true", b"private=true" * 3000):
            run = subprocess.run(["node", script], input=raw, capture_output=True, timeout=5)
            self.assertEqual(run.returncode, 1)
            self.assertEqual(run.stdout, b"")
            self.assertEqual(run.stderr, b"SIFT02 Cache digest mismatch. Check the pinned revision and file order.\n")
