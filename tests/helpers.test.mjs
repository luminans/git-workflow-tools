import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, requireClean, execute, mustRun } from "../tools/git.mjs";
import { config, selectTests } from "../tools/test-selection.mjs";
import * as selection from "../tools/selection.mjs";
import { createReport } from "../tools/report.mjs";

function temporary(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-helpers-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("legacy selection entry point re-exports the covered implementation", () => {
  assert.equal(config, selection.config);
  assert.equal(selectTests, selection.selectTests);
});

test("Git helper detects untracked, staged and unstaged changes", (t) => {
  const dir = temporary(t);
  git(["init", "-q"], dir);
  requireClean(dir);
  writeFileSync(path.join(dir, "example.txt"), "first");
  assert.throws(() => requireClean(dir), /unstaged and untracked/);
  git(["add", "example.txt"], dir);
  requireClean(dir);
  writeFileSync(path.join(dir, "example.txt"), "second");
  assert.throws(() => requireClean(dir), /unstaged and untracked/);
  assert.throws(() => git(["not-a-real-git-command"], dir));
});

test("command execution validates arguments and preserves failure diagnostics", (t) => {
  const dir = temporary(t);
  for (const command of [null, [], [""], ["node", 1]]) {
    assert.throws(() => execute(command, dir), /nonempty array/);
  }
  const result = execute(
    ["node", "-e", "process.stderr.write('failure');process.exit(7)"],
    dir,
  );
  assert.equal(result.code, 7);
  assert.match(result.output, /failure/);
  assert.throws(
    () => mustRun(["node", "-e", "process.exit(3)"], dir),
    /exited with 3/,
  );
  mustRun(["node", "-e", "process.exit(0)"], dir);
  const missing = execute([path.join(dir, "missing-executable")], dir);
  assert.notEqual(missing.code, 0);
  assert.ok(missing.output.length);
});

test("configuration overrides defaults and selection handles edge cases", (t) => {
  const dir = temporary(t);
  assert.deepEqual(config(dir), {
    fullTestCommand: ["node", "--test"],
    testMappings: {},
  });
  writeFileSync(
    path.join(dir, "workflow.config.json"),
    JSON.stringify({
      fullTestCommand: ["node", "check.mjs"],
      testMappings: {
        "src/a.js": ["b.test.mjs", "a.test.mjs"],
        "src/all.js": [],
        "src/bad.js": null,
      },
    }),
  );
  const settings = config(dir);
  assert.deepEqual(settings.fullTestCommand, ["node", "check.mjs"]);
  assert.deepEqual(
    selectTests(["src\\a.js", "a.test.mjs", "README.MD"], settings),
    { full: false, tests: ["a.test.mjs", "b.test.mjs"] },
  );
  for (const file of ["src/all.js", "src/bad.js", "unknown.js"]) {
    assert.equal(selectTests([file], settings).full, true);
  }
  assert.deepEqual(selectTests([], settings), { full: false, tests: [] });
  writeFileSync(path.join(dir, "workflow.config.json"), "{");
  assert.throws(() => config(dir), SyntaxError);
});

test("reports archive success and retain command and non-command failures", (t) => {
  const dir = temporary(t);
  assert.throws(() => createReport(dir, "unknown"), /Unknown workflow/);
  const report = createReport(dir, "commit", ["src/a.js"]);
  report.run(["node", "-e", "process.stdout.write('passed')"]);
  report.finish("abc123");
  const reports = path.join(dir, "tests", "reports");
  assert.match(
    readFileSync(path.join(reports, "commit-abc123.txt"), "utf8"),
    /src\/a\.js[\s\S]*passed[\s\S]*Commit: abc123/,
  );
  assert.match(
    readFileSync(
      path.join(reports, "commit-abc123-ai-agent-prompt.txt"),
      "utf8",
    ),
    /No repair needed/,
  );
  const failed = createReport(dir, "submit");
  assert.throws(
    () =>
      failed.run([
        "node",
        "-e",
        "process.stderr.write('broken check');process.exit(1)",
      ]),
    /Tests failed/,
  );
  failed.finish(null, Error("failed"));
  assert.match(readFileSync(failed.prompt, "utf8"), /broken check/);
  const other = createReport(dir, "submit");
  other.finish(null, Error("configuration failed"));
  assert.match(readFileSync(other.prompt, "utf8"), /configuration failed/);
  const silent = createReport(dir, "commit");
  assert.throws(() => silent.run(["node", "-e", "process.exit(1)"]));
  silent.finish(null, Error("failed"));
  assert.match(readFileSync(silent.prompt, "utf8"), /without output/);
  const plain = createReport(dir, "submit");
  plain.finish(null, "plain failure");
  assert.match(readFileSync(plain.prompt, "utf8"), /plain failure/);
});
