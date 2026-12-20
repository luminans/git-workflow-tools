import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { formatFiles, main } from "../tools/format.mjs";

test("formatters check and write JavaScript and HTML without changing clean files", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [kind, name, input, expected] of [
    ["js", "example.mjs", "const x={a:1}", "const x = { a: 1 };\n"],
    [
      "html",
      "example.html",
      "<div><p>Hello</p></div>",
      "<div><p>Hello</p></div>\n",
    ],
  ]) {
    const file = path.join(dir, name);
    writeFileSync(file, input);
    assert.deepEqual(await formatFiles(kind, [file]), [
      { file, changed: true },
    ]);
    assert.equal(readFileSync(file, "utf8"), input);
    assert.deepEqual(await formatFiles(kind, [file], true), [
      { file, changed: true },
    ]);
    assert.equal(readFileSync(file, "utf8"), expected);
    assert.deepEqual(await formatFiles(kind, [file], true), [
      { file, changed: false },
    ]);
  }
});

test("invalid inputs and parse errors leave earlier files untouched", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-errors-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const good = path.join(dir, "good.js"),
    bad = path.join(dir, "bad.js");
  writeFileSync(good, "let x=1");
  writeFileSync(bad, "const =");
  await assert.rejects(formatFiles("css", [good]), /Choose js or html/);
  await assert.rejects(formatFiles("js", []), /at least one/);
  await assert.rejects(formatFiles("html", [good]), /Unsupported/);
  await assert.rejects(
    formatFiles("js", [path.join(dir, "missing.js")]),
    /ENOENT/,
  );
  await assert.rejects(formatFiles("js", [good, bad], true));
  assert.equal(readFileSync(good, "utf8"), "let x=1");
});

test("formatting preserves Windows line endings", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-crlf-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "windows.js");
  writeFileSync(file, "const x = 1;\r\nconst y=2;\r\n");
  await formatFiles("js", [file], true);
  assert.equal(readFileSync(file, "utf8"), "const x = 1;\r\nconst y = 2;\r\n");
});

test("CLI reports changes, errors, help and exit status", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-format-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "file.js"),
    messages = [];
  const log = {
    log: (msg) => messages.push(msg),
    error: (msg) => messages.push(msg),
  };
  writeFileSync(file, "let x=1");
  assert.equal(await main(["--help"], log), 0);
  assert.match(messages.pop(), /Usage/);
  assert.equal(await main(["js", "--check", file], log), 1);
  assert.match(messages.pop(), /Needs formatting/);
  assert.equal(await main(["js", "--write", file], log), 0);
  assert.match(messages.pop(), /Formatted/);
  assert.equal(await main(["js", file], log), 0);
  assert.match(messages.pop(), /Unchanged/);
  for (const args of [
    ["js", "--bad", file],
    ["js", "--check", "--write", file],
    [],
    ["js"],
  ]) {
    assert.equal(await main(args, log), 1);
    assert.ok(messages.pop());
  }
  const result = spawnSync(
    process.execPath,
    ["tools/format.mjs", "js", "--check", file],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Unchanged/);
});
