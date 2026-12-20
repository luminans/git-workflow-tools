import { git, root, requireClean, mustRun } from "./git.mjs";
import { config } from "./selection.mjs";
import { createReport } from "./report.mjs";

try {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h"))
    console.log("Usage: node tools/submit.mjs [remote [branch]]");
  else {
    if (args.length > 2 || args.some((arg) => arg.startsWith("-")))
      throw Error("Pass a remote and optional branch.");
    const cwd = root();
    requireClean(cwd);
    if (git(["diff", "--cached", "--name-only", "-z"], cwd))
      throw Error("Commit staged changes first.");
    const branch = git(
      ["symbolic-ref", "--quiet", "--short", "HEAD"],
      cwd,
    ).trim();
    const remote = args[0] || "origin";
    const destination = args[1] || branch;
    git(["check-ref-format", "refs/heads/" + destination], cwd);
    const commit = git(["rev-parse", "HEAD"], cwd).trim();
    const report = createReport(cwd, "submit");
    try {
      const settings = config(cwd);
      if (settings.formatCoverage)
        report.run(["node", "tools/format-coverage.mjs", "submit"]);
      report.run(settings.workflowChecks?.submit || settings.fullTestCommand);
      report.finish(commit);
    } catch (error) {
      report.finish(null, error);
      throw error;
    } finally {
      console.log("Submit report:", report.latest);
    }
    mustRun(["git", "push", remote, "HEAD:refs/heads/" + destination], cwd);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
