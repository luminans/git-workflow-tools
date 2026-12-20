import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  cpSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tools = fileURLToPath(new URL("../tools/", import.meta.url));

function fixture(t) {
  const temp = mkdtempSync(path.join(os.tmpdir(), "workflow-cli-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const repo = path.join(temp, "repo");
  mkdirSync(repo);
  cpSync(tools, path.join(repo, "tools"), { recursive: true });
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(temp, "no-config"),
  };
  for (const key of Object.keys(env)) {
    if (
      /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|PREFIX|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(
        key,
      ) ||
      ["NODE_TEST_CONTEXT", "NODE_V8_COVERAGE"].includes(key)
    )
      delete env[key];
  }
  function run(command, args, cwd = repo) {
    return spawnSync(command, args, { cwd, env, encoding: "utf8" });
  }
  function ok(command, args, cwd = repo) {
    const result = run(command, args, cwd);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout.trim();
  }
  const cli = (name, ...args) =>
    run(process.execPath, [path.join(tools, name + ".mjs"), ...args]);
  const write = (name, value) => writeFileSync(path.join(repo, name), value);
  write(".gitignore", "tests/reports/\n");
  write(
    "workflow.config.json",
    JSON.stringify({ fullTestCommand: ["node", "-e", "process.exit(0)"] }),
  );
  ok("git", ["init", "-b", "main"]);
  ok("git", ["config", "user.name", "Test"]);
  ok("git", ["config", "user.email", "test@example.invalid"]);
  ok("git", ["config", "core.hooksPath", path.join(temp, "no-hooks")]);
  return { temp, repo, run, ok, cli, write };
}

test("commit CLI validates arguments and refuses dirty or failing checks", (t) => {
  const { cli, write, ok, repo } = fixture(t);
  assert.match(cli("commit", "--help").stdout, /Usage/);
  assert.notEqual(cli("commit").status, 0);
  assert.match(cli("commit", "-m", "empty").stdout, /No staged changes/);
  ok("git", ["add", "."]);
  write("untracked.txt", "unstaged");
  assert.match(cli("commit", "-m", "dirty").stderr, /Stage or remove/);
  write(
    "workflow.config.json",
    JSON.stringify({
      fullTestCommand: [
        "node",
        "-e",
        "console.error('check failed');process.exit(2)",
      ],
    }),
  );
  const failed = cli("commit", "--all", "-m", "fail");
  assert.notEqual(failed.status, 0);
  assert.match(
    readFileSync(
      path.join(repo, "tests/reports/commit-ai-agent-prompt.txt"),
      "utf8",
    ),
    /check failed/,
  );
  assert.notEqual(ok("git", ["status", "--short"]).length, 0);
});

test("commit CLI runs selected tests and skips Markdown-only checks", (t) => {
  const { cli, write, ok } = fixture(t);
  const initial = cli("commit", "--all", "-m", "initial");
  assert.equal(initial.status, 0, initial.stderr + initial.stdout);
  write(
    "smoke.test.mjs",
    "import test from 'node:test'; test('selected smoke', () => {});\n",
  );
  const selected = cli("commit", "--all", "-m", "selected");
  assert.equal(selected.status, 0, selected.stderr + selected.stdout);
  assert.match(selected.stdout, /selected smoke/);
  write("README.md", "# Example\n");
  ok("git", ["add", "README.md"]);
  const docs = cli("commit", "-m", "docs");
  assert.equal(docs.status, 0, docs.stderr + docs.stdout);
  assert.match(docs.stdout, /Selected tests: none/);
});

test("workflow-specific checks override defaults for commit and submit", (t) => {
  const { temp, repo, cli, write, ok } = fixture(t);
  cpSync(path.resolve("vendor"), path.join(repo, "vendor"), {
    recursive: true,
  });
  write(".gitignore", "node_modules/\ntests/reports/\n");
  write(
    "workflow.config.json",
    JSON.stringify({
      formatCoverage: { strict: false },
      fullTestCommand: ["node", "-e", "process.exit(9)"],
      workflowChecks: {
        commit: ["node", "-e", "console.log('commit override')"],
        submit: ["node", "-e", "console.log('submit override')"],
      },
    }),
  );
  const committed = cli("commit", "--all", "-m", "override");
  assert.equal(committed.status, 0, committed.stderr + committed.stdout);
  assert.match(committed.stdout, /commit override/);
  assert.match(committed.stdout, /Formatting coverage report/);
  const remote = path.join(temp, "remote.git");
  ok("git", ["init", "--bare", remote], temp);
  ok("git", ["remote", "add", "origin", remote]);
  const submitted = cli("submit");
  assert.equal(submitted.status, 0, submitted.stderr + submitted.stdout);
  assert.match(submitted.stdout, /submit override/);
  assert.match(submitted.stdout, /Formatting coverage report/);
  assert.match(
    readFileSync(path.join(repo, "tests/reports/submit-latest.txt"), "utf8"),
    /submit override/,
  );
});

test("submit CLI checks clean state, blocks failures and pushes only to a local remote", (t) => {
  const { temp, repo, cli, write, ok } = fixture(t);
  assert.match(cli("submit", "--help").stdout, /Usage/);
  assert.notEqual(cli("submit", "--bad").status, 0);
  assert.match(cli("submit").stderr, /Stage or remove/);
  const initial = cli("commit", "--all", "-m", "initial");
  assert.equal(initial.status, 0, initial.stderr + initial.stdout);
  const head = ok("git", ["rev-parse", "HEAD"]);
  const remote = path.join(temp, "remote.git");
  ok("git", ["init", "--bare", remote], temp);
  ok("git", ["remote", "add", "origin", remote]);
  write(
    "workflow.config.json",
    JSON.stringify({
      fullTestCommand: [
        "node",
        "-e",
        "console.error('submit failed');process.exit(1)",
      ],
    }),
  );
  ok("git", ["add", "."]);
  assert.match(cli("submit").stderr, /Commit staged changes/);
  ok("git", ["commit", "-qm", "failing configuration"]);
  const failed = cli("submit");
  assert.notEqual(failed.status, 0);
  assert.match(
    readFileSync(
      path.join(repo, "tests/reports/submit-ai-agent-prompt.txt"),
      "utf8",
    ),
    /submit failed/,
  );
  write(
    "workflow.config.json",
    JSON.stringify({ fullTestCommand: ["node", "-e", "process.exit(0)"] }),
  );
  assert.equal(cli("commit", "--all", "-m", "repair").status, 0);
  const pushed = cli("submit", "origin", "published");
  assert.equal(pushed.status, 0, pushed.stderr + pushed.stdout);
  assert.notEqual(ok("git", ["rev-parse", "HEAD"]), head);
  assert.equal(
    ok("git", ["rev-parse", "published"], remote),
    ok("git", ["rev-parse", "HEAD"]),
  );
  assert.ok(
    existsSync(path.join(repo, "tests/reports/submit-ai-agent-prompt.txt")),
  );
});
