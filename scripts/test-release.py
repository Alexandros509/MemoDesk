"""Regression tests for the local post-publication cleanup gate."""
from contextlib import ExitStack
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("release", Path(__file__).with_name("verify-release.py"))
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class CleanupGate(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        base = Path(stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        self.archive = base / "archive"
        self.archive.mkdir()
        self.root = base / "repo"
        self.target = self.root / "src-tauri/target"
        self.target.mkdir(parents=True)
        (self.root / "package.json").write_text('{"version":"1.0.0"}')
        stack.enter_context(patch.object(release, "ROOT", self.root))
        stack.enter_context(patch.object(release, "TARGET", self.target))
        self.args = ["verify-release.py", str(self.archive)]
        stack.enter_context(patch("sys.argv", self.args))
        self.verify = stack.enter_context(patch.object(release, "verify", return_value={}))
        self.output = stack.enter_context(patch.object(release, "output", side_effect=["sha", "sha", ""]))
        self.run = stack.enter_context(patch.object(release.subprocess, "run"))

    def test_published(self):
        release.main()
        self.run.assert_called_once_with(["cargo", "clean", "--manifest-path",
            str(self.root / "src-tauri/Cargo.toml"), "--target-dir", str(self.target)],
            cwd=self.root, check=True)
        self.assertTrue((self.archive / "github-published-verification.json").exists())

    def test_draft(self):
        self.args.append("--draft")
        release.main()
        self.run.assert_not_called()

    def test_mismatch(self):
        self.verify.side_effect = RuntimeError("asset mismatch")
        with self.assertRaises(RuntimeError):
            release.main()
        self.run.assert_not_called()

    def test_changed_commit(self):
        self.output.side_effect = ["sha", "another"]
        with self.assertRaises(RuntimeError):
            release.main()
        self.run.assert_not_called()

    def test_archive_in_target(self):
        self.args[1] = str(self.target)
        with self.assertRaises(RuntimeError):
            release.main()
        self.run.assert_not_called()

    def test_cleanup_failure_propagates(self):
        self.run.side_effect = OSError("busy")
        with self.assertRaises(OSError):
            release.main()


if __name__ == "__main__":
    unittest.main()
