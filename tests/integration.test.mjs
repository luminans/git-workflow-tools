import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

test("commit and submit test a local repository and save separate reports", () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "workflow-integration-"));
  const repo = path.join(temp, "repo"),
    remote = path.join(temp, "remote.git");
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(temp, "no-config"),
  };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_V8_COVERAGE;
  for (const key of Object.keys(env))
    if (
      /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|PREFIX|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(
        key,
      )
    )
      delete env[key];
  function run(command, args, cwd = repo) {
    const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr + "\n" + result.stdout);
    return result.stdout.trim();
  }
  try {
    mkdirSync(repo);
    cpSync(path.resolve("tools"), path.join(repo, "tools"), {
      recursive: true,
    });
    mkdirSync(path.join(repo, "tests"));
    writeFileSync(
      path.join(repo, ".gitignore"),
      "tests/reports/\nnode_modules/\n",
    );
    cpSync(path.resolve("vendor"), path.join(repo, "vendor"), {
      recursive: true,
    });
    writeFileSync(
      path.join(repo, "workflow.config.json"),
      JSON.stringify({ formatCoverage: { strict: false } }),
    );
    writeFileSync(
      path.join(repo, "tests", "smoke.test.mjs"),
      "import test from 'node:test'; test('smoke', () => {});\n",
    );
    run("git", ["init", "-b", "main"]);
    run("git", ["config", "user.name", "Test"]);
    run("git", ["config", "user.email", "test@example.invalid"]);
    run("git", ["config", "core.hooksPath", path.join(temp, "no-hooks")]);
    run("git", ["add", "."]);
    run("node", ["tools/commit.mjs", "-m", "Initial"]);
    run("git", ["init", "--bare", remote], temp);
    run("git", ["remote", "add", "origin", remote]);
    run("node", ["tools/submit.mjs", "origin"]);
    const head = run("git", ["rev-parse", "HEAD"]);
    assert.equal(run("git", ["rev-parse", "main"], remote), head);
    for (const kind of ["commit", "submit"]) {
      assert.match(
        readFileSync(
          path.join(repo, "tests", "reports", kind + "-format-coverage.md"),
          "utf8",
        ),
        /Formatting|formatting/,
      );
      assert.match(
        readFileSync(
          path.join(repo, "tests", "reports", kind + "-latest.txt"),
          "utf8",
        ),
        /smoke/,
      );
      assert.match(
        readFileSync(
          path.join(repo, "tests", "reports", kind + "-ai-agent-prompt.txt"),
          "utf8",
        ),
        /No repair needed/,
      );
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
