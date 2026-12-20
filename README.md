# Git Workflow Tools

Node.js helpers for testing staged changes before committing, running the full suite before pushing, and formatting JavaScript and HTML. Requires Node.js 22+ and Git.

## Install

Copy the tools and vendor directories, workflow.config.json and the tests/reports/ entry from .gitignore into your repository. Run commands from its root. The included tests verify the helpers with temporary local Git repositories.

The required Prettier 3.6.2 standalone files and plugins are included in vendor/prettier with their MIT license. No package installation or network access is needed.

## Format JavaScript and HTML

```sh
node tools/format.mjs js --check src/example.js
node tools/format.mjs html --write index.html
```

Pass explicit file paths. JavaScript accepts .js, .mjs and .cjs, and HTML accepts .html and .htm. Check is the default and exits with status 1 when formatting differs. Write updates the named files after all files have parsed successfully. Formatting uses Prettier's default options with the corresponding parser and preserves the detected line endings.

Formatting is required by this repository's commit and submit checks.

## Formatting coverage

Run `node tools/format-coverage.mjs commit` or `node tools/format-coverage.mjs submit` from the repository root. The report measures the percentage of tracked files already formatted by Prettier, separately for JavaScript and HTML. Files with parse or read errors appear in the diagnostics and count as unformatted. A language with no tracked files shows N/A.

Reports and repair prompts are written to `tests/reports/<workflow>-format-coverage.md` and `tests/reports/<workflow>-format-ai-agent-prompt.txt`. Use `--strict` to return a failing exit code when any file needs attention.

The commit and submit helpers enforce formatting when `"formatCoverage": { "exclude": ["vendor"], "strict": true }` is configured. Exclusions are repository-relative paths or directory prefixes. Reports do not modify source files.

## Commit

```sh
git add <files>
node tools/commit.mjs -m "Describe the change"
```

Use `--all` to stage all changes first. The helper requires the working tree to match the staged snapshot, runs selected tests, and commits only on success. Unknown changes run the full suite. Markdown changes need no tests.

## Submit

```sh
node tools/submit.mjs
node tools/submit.mjs origin branch-name
```

The helper requires a clean tree, runs the full suite, and pushes HEAD to the named branch. The default remote is origin. Existing Git hooks still run.

## Configure

Edit workflow.config.json. Commands are arrays of executable and arguments; no shell is invoked. The literal executable `node` uses the current Node executable.

```json
{
  "fullTestCommand": ["node", "--test"],
  "testMappings": {
    "src/example.js": ["tests/example.test.mjs"]
  }
}
```

Mappings select exact paths. Changed test files run directly. Unmapped non-Markdown files run the full command. Configure mappings conservatively for shared dependencies. Test paths must be accepted by Node's --test.

Optional `workflowChecks.commit` and `workflowChecks.submit` command arrays override the default checks for their respective workflows. This repository uses them to enforce the coverage gate on every commit and submit.

## Reports

Reports and AI repair prompts are saved separately under tests/reports/. Each workflow has a latest report and prompt. Successful checks also archive files using the commit hash. Failed checks preserve diagnostics and prevent the commit or push. A failed Git push can be retried after resolving its error.

Run `node tests/coverage.mjs commit` or `node tests/coverage.mjs submit` to check either workflow independently. Each requires 100% line, function and branch coverage and saves `<workflow>-tests.txt` and `<workflow>-coverage.txt` under `tests/reports/`. Node excludes test-named files from coverage. The compatibility export `tools/test-selection.mjs` is exercised by the tests, and its implementation is covered in `tools/selection.mjs`.

## Coverage rules for collaborators and AI agents

- Require 100% line, function and branch coverage for every measured tool module. Both commit and submit must pass their coverage gates.
- Add meaningful assertions for normal behavior, errors and edge cases. Inspect the test and coverage reports in `tests/reports/` when a gate fails.
- Do not weaken assertions, lower thresholds, exclude reachable code or add tests that only execute code without checking behavior.
- Remove genuinely unreachable code only after verifying that removal preserves behavior. Explain the finding in the change.
- After changes, run both `node tests/coverage.mjs commit` and `node tests/coverage.mjs submit` from the repository root. Fix failures and repeat until both gates pass.
- Before committing or pushing, use the workflow helpers and confirm the corresponding report says `Gate: PASS`. If a gate cannot pass, report the exact remaining locations and reason.

These instructions apply to human contributors and AI coding agents. Node.js 24 is used for the coverage gate in CI.

## License

MIT. See LICENSE.

## Python testing and formatting

Install the optional Python tooling in a virtual environment with
`python -m pip install black coverage`. Python is required when using these
commands. Run from the repository root.

```sh
python tools/python-quality.py format --check path/to/file.py
python tools/python-quality.py format --write path/to/file.py
python tools/python-quality.py test commit
python tools/python-quality.py test submit
```

Formatting uses Black. Testing discovers `tests/test_*.py` with unittest
and requires 100% Python line and branch coverage under `tools/`.
Reports are saved to `tests/reports/<workflow>-python-tests.txt` and
`tests/reports/<workflow>-python-coverage.txt`, including missing lines.
Add the test command to your repository's workflow checks to enforce it.

## HTML source-line checks

Import `reportHtmlLines` from `tools/html-line-coverage.mjs` and call
`reportHtmlLines(root, ["index.html"], reportDirectory)`. It returns page
counts and failures and writes annotated source files under `html-lines/`.
PASS and FAIL identify lines containing checked IDs or local references.
A dash marks unassessed lines. This lightweight scanner does not measure
browser execution or validate all HTML syntax. Browser interaction checks
remain application-specific.

To measure a different source directory from the project root, pass
`--source scripts` to the test command, for example
`python tools/python-quality.py test commit --source scripts`.
