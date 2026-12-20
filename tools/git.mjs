import { spawnSync } from "node:child_process";

export function git(args, cwd = process.cwd()) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0)
    throw Error(
      result.stderr?.trim() || result.error?.message || "Git command failed",
    );
  return result.stdout;
}

export function root() {
  return git(["rev-parse", "--show-toplevel"]).trim();
}

export function requireClean(root) {
  if (
    git(["diff", "--name-only", "-z"], root) ||
    git(["ls-files", "--others", "--exclude-standard", "-z"], root)
  ) {
    throw Error("Stage or remove unstaged and untracked files first.");
  }
}

export function execute(command, cwd) {
  if (
    !Array.isArray(command) ||
    !command.length ||
    command.some((x) => typeof x !== "string" || !x)
  ) {
    throw Error("Test command must be a nonempty array of strings.");
  }
  const executable = command[0] === "node" ? process.execPath : command[0];
  const result = spawnSync(executable, command.slice(1), {
    cwd,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  return {
    code: result.status,
    output:
      (result.stdout || "") +
      (result.stderr || "") +
      (result.error ? "\n" + result.error.message : ""),
  };
}

export function mustRun(command, cwd) {
  const result = execute(command, cwd);
  if (result.code !== 0)
    throw Error(command[0] + " exited with " + result.code);
}
