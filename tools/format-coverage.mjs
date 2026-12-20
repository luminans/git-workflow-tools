import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { git, root } from "./git.mjs";
import { formatFiles } from "./format.mjs";
import { config } from "./selection.mjs";

// Measure formatting compliance for tracked files in the working tree.
export async function measureFormatting(cwd, excluded = []) {
  const files = git(["ls-files", "--cached", "-z"], cwd)
    .split("\0")
    .filter(Boolean);
  const groups = { js: [], html: [] };
  for (const file of files) {
    if (
      excluded.some(
        (prefix) =>
          file === prefix || file.startsWith(prefix.replace(/\/$/, "") + "/"),
      )
    )
      continue;
    const ext = path.extname(file).toLowerCase();
    const kind = [".js", ".mjs", ".cjs"].includes(ext)
      ? "js"
      : [".html", ".htm"].includes(ext)
        ? "html"
        : null;
    if (!kind) continue;
    try {
      const [result] = await formatFiles(kind, [path.join(cwd, file)]);
      groups[kind].push({
        file,
        status: result.changed ? "needs formatting" : "formatted",
      });
    } catch (error) {
      groups[kind].push({ file, status: "error", error: error.message });
    }
  }
  return groups;
}

export function writeFormattingReport(cwd, workflow, groups) {
  if (!["commit", "submit"].includes(workflow))
    throw Error("Choose commit or submit.");
  const dir = path.join(cwd, "tests", "reports");
  mkdirSync(dir, { recursive: true });
  const lines = [
    "# " + workflow + " formatting coverage",
    "",
    "| Type | Formatted | Total | Coverage |",
    "| --- | ---: | ---: | ---: |",
  ];
  const problems = [];
  for (const [kind, files] of Object.entries(groups)) {
    const count = files.filter((file) => file.status === "formatted").length;
    const percent = files.length
      ? ((100 * count) / files.length).toFixed(1) + "%"
      : "N/A";
    lines.push(
      "| " +
        kind +
        " | " +
        count +
        " | " +
        files.length +
        " | " +
        percent +
        " |",
    );
    problems.push(
      ...files
        .filter((file) => file.status !== "formatted")
        .map((file) => ({ kind, ...file })),
    );
  }
  lines.push("", "## Files requiring attention", "");
  for (const problem of problems) {
    lines.push(
      "- " +
        problem.file +
        " (" +
        problem.kind +
        ", " +
        problem.status +
        ")" +
        (problem.error ? "\n  " + problem.error.replaceAll("\n", "\n  ") : ""),
    );
  }
  if (!problems.length) lines.push("None.");
  const report = path.join(dir, workflow + "-format-coverage.md");
  const prompt = path.join(dir, workflow + "-format-ai-agent-prompt.txt");
  writeFileSync(report, lines.join("\n") + "\n");
  writeFileSync(
    prompt,
    problems.length
      ? "Fix the formatting issues listed in tests/reports/" +
          workflow +
          "-format-coverage.md.\n" +
          "Inspect errors before formatting. Preserve behavior and rerun the formatting coverage check.\n" +
          problems.map((p) => p.file + ": " + p.status).join("\n") +
          "\n"
      : "Formatting checks passed. No repair needed.\n",
  );
  return {
    report,
    prompt,
    passed: problems.length === 0,
    summary: lines.slice(0, 4 + Object.keys(groups).length).join("\n"),
  };
}

export async function main(args, log = console) {
  const [workflow, ...flags] = args;
  if (
    !["commit", "submit"].includes(workflow) ||
    flags.some((flag) => flag !== "--strict")
  ) {
    log.error("Usage: node tools/format-coverage.mjs commit|submit [--strict]");
    return 1;
  }
  const cwd = root();
  const settings = config(cwd).formatCoverage || {};
  const groups = await measureFormatting(cwd, settings.exclude || []);
  const result = writeFormattingReport(cwd, workflow, groups);
  log.log(result.summary);
  log.log("Formatting coverage report: " + result.report);
  log.log("Formatting repair prompt: " + result.prompt);
  return (flags.includes("--strict") || settings.strict) && !result.passed
    ? 1
    : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
