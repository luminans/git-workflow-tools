import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  measureFormatting,
  writeFormattingReport,
  main,
} from "../tools/format-coverage.mjs";

test("reports per-language compliance, errors, exclusions and strict failures", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-coverage-"));
  const previous = process.cwd();
  t.after(() => {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  });
  const run = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  assert.equal(run(["init", "-q"]).status, 0);
  mkdirSync(path.join(dir, "vendor"));
  for (const [name, content] of Object.entries({
    "good.js": "const x = 1;\n",
    "bad.js": "let x=1",
    "broken.js": "const =",
    "page.html": "<p>Hello</p>\n",
    "vendor/ignored.js": "invalid =",
    "notes.txt": "text",
  }))
    writeFileSync(path.join(dir, name), content);
  assert.equal(run(["add", "."]).status, 0);
  const groups = await measureFormatting(dir, ["vendor"]);
  assert.equal((await measureFormatting(dir)).js.length, 4);
  assert.deepEqual(
    groups.js.map((f) => [f.file, f.status]),
    [
      ["bad.js", "needs formatting"],
      ["broken.js", "error"],
      ["good.js", "formatted"],
    ],
  );
  assert.equal(groups.html[0].status, "formatted");
  assert.throws(() => writeFormattingReport(dir, "other", groups), /Choose/);
  const result = writeFormattingReport(dir, "commit", groups);
  assert.equal(result.passed, false);
  assert.match(readFileSync(result.report, "utf8"), /33.3%[\s\S]*broken.js/);
  assert.match(readFileSync(result.prompt, "utf8"), /bad.js/);
  const empty = writeFormattingReport(dir, "submit", { js: [], html: [] });
  assert.equal(empty.passed, true);
  assert.match(readFileSync(empty.report, "utf8"), /N\/A/);
  assert.match(readFileSync(empty.prompt, "utf8"), /No repair needed/);
  process.chdir(dir);
  writeFileSync(
    path.join(dir, "workflow.config.json"),
    JSON.stringify({ formatCoverage: { exclude: ["vendor"] } }),
  );
  const log = { log() {}, error() {} };
  assert.equal(await main([], log), 1);
  assert.equal(await main(["commit", "--bad"], log), 1);
  assert.equal(await main(["commit"], log), 0);
  assert.equal(await main(["submit", "--strict"], log), 1);
  writeFileSync(
    path.join(dir, "workflow.config.json"),
    JSON.stringify({ formatCoverage: { exclude: ["vendor"], strict: true } }),
  );
  assert.equal(await main(["submit"], log), 1);
});

test("default settings and CLI write reports without enforcing formatting", (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-defaults-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  assert.equal(run(["init", "-q"]).status, 0);
  const cli = fileURLToPath(
    new URL("../tools/format-coverage.mjs", import.meta.url),
  );
  const result = spawnSync(process.execPath, [cli, "commit"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    readFileSync(
      path.join(dir, "tests/reports/commit-format-coverage.md"),
      "utf8",
    ),
    /N\/A/,
  );
});

test("format coverage CLI handles invalid repositories", () => {
  const cli = fileURLToPath(
    new URL("../tools/format-coverage.mjs", import.meta.url),
  );
  const result = spawnSync(process.execPath, [cli, "commit"], {
    cwd: os.tmpdir(),
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.ok(result.stderr);
});
