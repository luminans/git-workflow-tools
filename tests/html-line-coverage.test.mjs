import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { reportHtmlLines } from "../tools/html-line-coverage.mjs";

test("annotates checked, failed and unassessed source lines", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "html-lines-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, "asset.svg"), "");
  writeFileSync(
    path.join(root, "index.html"),
    [
      '<!-- <p id="ignore"> -->',
      '<div id="one"><img src="asset.svg"></div>',
      '<p id="one"><a href="missing.html">bad</a></p>',
      '<a href="https://example.com">external</a><a href="#one">anchor</a>',
      "<script>const x = '<p id=\"one\">';</script>",
      '<a href="http://[">invalid</a><img src="%ZZ">',
      "<p>plain text</p>",
    ].join("\n"),
  );
  const report = reportHtmlLines(
    root,
    ["index.html"],
    path.join(root, "reports"),
  );
  assert.equal(report.failures, 4);
  assert.deepEqual(report.rows, [
    { page: "index.html", total: 7, checked: 3, failed: 2 },
  ]);
  const text = readFileSync(
    path.join(root, "reports/html-lines/index.html.txt"),
    "utf8",
  );
  assert.match(text, /1 ----/);
  assert.match(text, /2 PASS/);
  assert.match(text, /3 FAIL.*Duplicate id/);
  assert.match(text, /6 FAIL.*Invalid URL/);
  assert.match(text, /7 ----/);
  writeFileSync(
    path.join(root, "quotes.html"),
    "<p id='single'></p><p id=bare data=ignored></p>\n<object data='asset.svg'></object>",
  );
  const quotes = reportHtmlLines(
    root,
    ["quotes.html"],
    path.join(root, "reports"),
  );
  assert.equal(quotes.failures, 0);
  assert.equal(quotes.rows[0].checked, 2);
});
