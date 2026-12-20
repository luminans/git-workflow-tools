"""Format Python files with Black and measure Python tool coverage with coverage.py."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def run_module(arguments, **kwargs):
    return subprocess.run([sys.executable, "-m", *arguments], **kwargs)


def format_files(files, write=False):
    if not files or any(Path(file).suffix.lower() != ".py" for file in files):
        raise ValueError("Provide one or more .py files.")
    flags = [] if write else ["--check", "--diff"]
    return run_module(["black", *flags, *files]).returncode


def test_python(workflow, root=Path.cwd(), source="tools"):
    if workflow not in ("commit", "submit"):
        raise ValueError("Choose commit or submit.")
    reports = root / "tests" / "reports"
    reports.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="python-coverage-") as temp:
        env = {**os.environ, "COVERAGE_FILE": str(Path(temp) / ".coverage")}
        tests = run_module(
            [
                "coverage",
                "run",
                "--branch",
                "--source=" + source,
                "-m",
                "unittest",
                "discover",
                "-s",
                "tests",
                "-p",
                "test_*.py",
            ],
            cwd=root,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        coverage = run_module(
            ["coverage", "report", "-m", "--fail-under=100"],
            cwd=root,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
    output = tests.stdout + "\n" + coverage.stdout
    passed = tests.returncode == 0 and coverage.returncode == 0
    (reports / f"{workflow}-python-tests.txt").write_text(output, encoding="utf-8")
    (reports / f"{workflow}-python-coverage.txt").write_text(
        coverage.stdout + "\nGate: " + ("PASS" if passed else "FAIL") + "\n",
        encoding="utf-8",
    )
    print(output, end="")
    return 0 if passed else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    formatter = commands.add_parser("format")
    mode = formatter.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    formatter.add_argument("files", nargs="+")
    tester = commands.add_parser("test")
    tester.add_argument("workflow", choices=("commit", "submit"))
    tester.add_argument("--source", default="tools", help="Python source directory")
    args = parser.parse_args(argv)
    try:
        if args.command == "format":
            return format_files(args.files, args.write)
        return test_python(args.workflow, source=args.source)
    except (ValueError, OSError) as error:
        print(error, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
