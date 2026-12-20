import { parseArgs } from "node:util";
import { git, root, requireClean, mustRun } from "./git.mjs";
import { config, selectTests } from "./selection.mjs";
import { createReport } from "./report.mjs";

try {
  const { values } = parseArgs({
    options: {
      message: { type: "string", short: "m" },
      all: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help)
    console.log('Usage: node tools/commit.mjs -m "message" [--all]');
  else {
    if (!values.message?.trim())
      throw Error("Provide a commit message with -m.");
    const cwd = root();
    if (values.all) git(["add", "-A"], cwd);
    const changed = git(
      ["diff", "--cached", "--no-renames", "--name-only", "-z"],
      cwd,
    )
      .split("\0")
      .filter(Boolean);
    if (!changed.length) console.log("No staged changes to commit.");
    else {
      requireClean(cwd);
      const settings = config(cwd);
      const selection = selectTests(changed, settings);
      const report = createReport(cwd, "commit", changed);
      try {
        if (settings.formatCoverage)
          report.run(["node", "tools/format-coverage.mjs", "commit"]);
        console.log(
          "Selected tests:",
          selection.full ? "full suite" : selection.tests.join(", ") || "none",
        );
        if (settings.workflowChecks?.commit)
          report.run(settings.workflowChecks.commit);
        else if (selection.full) report.run(settings.fullTestCommand);
        else if (selection.tests.length)
          report.run(["node", "--test", ...selection.tests]);
        mustRun(["git", "commit", "-m", values.message], cwd);
        report.finish(git(["rev-parse", "HEAD"], cwd).trim());
      } catch (error) {
        report.finish(null, error);
        throw error;
      } finally {
        console.log("Commit report:", report.latest);
      }
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
