import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const workflow = process.argv[2];
if (!["commit", "submit"].includes(workflow) || process.argv.length !== 3) {
  console.error("Usage: node tests/coverage.mjs commit|submit");
  process.exit(1);
}
const tests = readdirSync(path.join(root, "tests"))
  .filter((name) => name.endsWith(".test.mjs"))
  .sort()
  .map((name) => "tests/" + name);
const result = spawnSync(
  process.execPath,
  [
    "--test",
    "--experimental-test-coverage",
    "--test-coverage-include=tools/*.mjs",
    "--test-coverage-lines=100",
    "--test-coverage-functions=100",
    "--test-coverage-branches=100",
    ...tests,
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
);
const output =
  (result.stdout || "") +
  (result.stderr || "") +
  (result.error ? "\n" + result.error.message : "");
const reports = path.join(root, "tests", "reports");
mkdirSync(reports, { recursive: true });
writeFileSync(path.join(reports, workflow + "-tests.txt"), output);
const start = output.indexOf("start of coverage report");
const end = output.indexOf("end of coverage report", start);
const coverage =
  start >= 0 && end >= 0
    ? output.slice(start, end + "end of coverage report".length)
    : "Coverage report unavailable.";
// Node treats test-selection.mjs as a test file. Its re-export is checked separately.
const modules = readdirSync(path.join(root, "tools")).filter(
  (name) => name.endsWith(".mjs") && name !== "test-selection.mjs",
);
const missing = modules.filter(
  (name) =>
    !coverage.split(/\r?\n/).some((line) =>
      line
        .split("|")[0]
        .trim()
        .endsWith(" " + name),
    ),
);
const passed =
  result.status === 0 && start >= 0 && end >= 0 && missing.length === 0;
const missingText = missing.length
  ? "\nMissing modules: " + missing.join(", ")
  : "";
writeFileSync(
  path.join(reports, workflow + "-coverage.txt"),
  "Workflow: " +
    workflow +
    "\nRequired lines, functions and branches: 100%\n" +
    coverage +
    missingText +
    "\nGate: " +
    (passed ? "PASS" : "FAIL") +
    "\n",
);
process.stdout.write(output);
if (missing.length) console.error("Missing coverage for:", missing.join(", "));
console.log("Reports saved in", reports);
process.exitCode = passed ? 0 : 1;
