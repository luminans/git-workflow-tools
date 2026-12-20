import contextlib
import importlib.util
import io
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOL = Path(__file__).resolve().parents[1] / "tools" / "python-quality.py"
spec = importlib.util.spec_from_file_location("python_quality", TOOL)
quality = importlib.util.module_from_spec(spec)
spec.loader.exec_module(quality)


class PythonQualityTests(unittest.TestCase):
    def test_format(self):
        with self.assertRaises(ValueError):
            quality.format_files([])
        with self.assertRaises(ValueError):
            quality.format_files(["a.js"])
        result = subprocess.CompletedProcess([], 3)
        with patch.object(quality, "run_module", return_value=result) as run:
            self.assertEqual(quality.format_files(["a.py"]), 3)
            run.assert_called_once_with(["black", "--check", "--diff", "a.py"])
            self.assertEqual(quality.format_files(["a.py"], True), 3)
            run.assert_called_with(["black", "a.py"])

    def test_workflow_reports(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(ValueError):
                quality.test_python("other", root)
            for test_code, coverage_code, expected in [(0, 0, 0), (1, 0, 1), (0, 1, 1)]:
                results = [
                    subprocess.CompletedProcess([], test_code, "tests\n"),
                    subprocess.CompletedProcess([], coverage_code, "coverage\n"),
                ]
                with patch.object(quality, "run_module", side_effect=results) as run:
                    with contextlib.redirect_stdout(io.StringIO()):
                        self.assertEqual(quality.test_python("commit", root), expected)
                    self.assertEqual(run.call_count, 2)
                    self.assertIn("--branch", run.call_args_list[0].args[0])
                    self.assertIn("--fail-under=100", run.call_args_list[1].args[0])
                report = (root / "tests/reports/commit-python-coverage.txt").read_text()
                self.assertIn("Gate: " + ("PASS" if expected == 0 else "FAIL"), report)
                self.assertIn(
                    "tests",
                    (root / "tests/reports/commit-python-tests.txt").read_text(),
                )

    def test_cli_and_errors(self):
        with patch.object(quality, "format_files", return_value=2):
            self.assertEqual(quality.main(["format", "--write", "a.py"]), 2)
        with patch.object(quality, "test_python", return_value=0) as run:
            self.assertEqual(quality.main(["test", "submit", "--source", "scripts"]), 0)
            run.assert_called_once_with("submit", source="scripts")
        with patch.object(quality, "format_files", side_effect=OSError("failed")):
            with contextlib.redirect_stderr(io.StringIO()) as stderr:
                self.assertEqual(quality.main(["format", "a.py"]), 1)
            self.assertIn("failed", stderr.getvalue())
        with patch.object(quality, "main", return_value=0):
            pass
        with patch("subprocess.run", return_value=subprocess.CompletedProcess([], 0)):
            self.assertEqual(quality.run_module(["black"]).returncode, 0)
        with patch.object(sys, "argv", [str(TOOL), "--help"]):
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(
                SystemExit
            ) as exit:
                runpy.run_path(str(TOOL), run_name="__main__")
            self.assertEqual(exit.exception.code, 0)


if __name__ == "__main__":
    unittest.main()
