import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { decide, needsE2e } from "./e2e-scope.mjs";

const directories = [];
after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true });
});

/** `before` のファイルをコミットした後、`change` を実行してコミットしたリポジトリを作る。 */
function repository(before, change) {
  const cwd = mkdtempSync(join(tmpdir(), "e2e-scope-"));
  directories.push(cwd);
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd });
  const write = (path) => {
    mkdirSync(join(cwd, dirname(path)), { recursive: true });
    writeFileSync(join(cwd, path), `${path}\n`);
  };
  const commit = () => {
    git("add", "--all");
    git("commit", "--quiet", "--allow-empty", "--no-verify", "--message", "c");
  };
  git("init", "--quiet");
  for (const path of before) write(path);
  commit();
  change({ write, move: (from, to) => renameSync(join(cwd, from), join(cwd, to)) });
  commit();
  return cwd;
}

describe("needsE2e", () => {
  it("一覧の文書だけなら実行しない", () => {
    assert.equal(needsE2e(["context/testing/e2e.md", "CONTRIBUTING.md"]), false);
  });

  it("apps の README だけなら実行しない", () => {
    assert.equal(needsE2e(["apps/runtime-images/README.md", "apps/web/README.md"]), false);
  });

  it("コードを含むなら実行する", () => {
    assert.equal(needsE2e(["CONTRIBUTING.md", "apps/web/src/pages/index.astro"]), true);
  });

  it("一覧に無い文書は実行する", () => {
    for (const path of [
      "docs/screens/site/top-garden.md",
      "docs/adr/index.md",
      "apps/web/DesignDoc.md",
      "apps/web/src/content/articles/a.md",
      "packages/ui/src/docs/はじめに.mdx",
      "packages/ui/DESIGN.md",
      "materials/samples/hono/README.md",
      "context/diagram.svg",
    ]) {
      assert.equal(needsE2e([path]), true, path);
    }
  });

  it("差分が空なら実行する", () => {
    assert.equal(needsE2e([]), true);
  });
});

describe("decide", () => {
  it("一覧の文書だけの差分は実行しない", () => {
    const cwd = repository(["src/a.ts"], ({ write }) => write("context/a.md"));
    assert.equal(decide("HEAD^1", "HEAD", cwd), false);
  });

  it("コードを一覧の文書の名前に改名した差分は、前のパスを見て実行する", () => {
    const cwd = repository(["src/a.ts", "context/b.md"], ({ move }) =>
      move("src/a.ts", "context/a.md"),
    );
    assert.equal(decide("HEAD^1", "HEAD", cwd), true);
  });

  it("一覧の文書をコードの名前に改名した差分は、後のパスを見て実行する", () => {
    const cwd = repository(["context/a.md", "src/b.ts"], ({ move }) =>
      move("context/a.md", "src/a.ts"),
    );
    assert.equal(decide("HEAD^1", "HEAD", cwd), true);
  });

  it("空の差分と、差分を取れないときは実行する", () => {
    const cwd = repository(["context/a.md"], () => {});
    assert.equal(decide("HEAD^1", "HEAD", cwd), true);
    assert.equal(decide("no-such-commit", "HEAD", cwd), true);
  });
});
