import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { execute } from "./git.mjs";

export function createReport(root, workflow, changed = []) {
  if (!["commit", "submit"].includes(workflow))
    throw Error("Unknown workflow.");
  const dir = path.join(root, "tests", "reports");
  mkdirSync(dir, { recursive: true });
  const latest = path.join(dir, workflow + "-latest.txt");
  const prompt = path.join(dir, workflow + "-ai-agent-prompt.txt");
  writeFileSync(
    latest,
    "Workflow: " +
      workflow +
      "\nStarted: " +
      new Date().toISOString() +
      "\nChanged files:\n" +
      changed.join("\n") +
      "\n",
  );
  let failure = "";
  function run(command) {
    const result = execute(command, root);
    appendFileSync(
      latest,
      "\n$ " +
        command.join(" ") +
        "\n" +
        result.output +
        "\nExit: " +
        result.code +
        "\n",
    );
    if (result.code !== 0) {
      failure = result.output || "Test process failed without output.";
      throw Error("Tests failed.");
    }
  }
  function finish(commit, error) {
    const text = error
      ? "## " +
        workflow +
        " failed\n\n" +
        "Fix the failing checks while preserving existing behavior.\n\n" +
        "## Diagnostics\n" +
        (failure || error.message || String(error)) +
        "\n\nSee tests/reports/" +
        workflow +
        "-latest.txt for details.\n"
      : "Checks passed. No repair needed.\n";
    writeFileSync(prompt, text);
    if (commit) {
      appendFileSync(latest, "\nCommit: " + commit + "\n");
      copyFileSync(latest, path.join(dir, workflow + "-" + commit + ".txt"));
      copyFileSync(
        prompt,
        path.join(dir, workflow + "-" + commit + "-ai-agent-prompt.txt"),
      );
    }
  }
  return { latest, prompt, run, finish };
}
