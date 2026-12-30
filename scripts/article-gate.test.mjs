import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  changedFiles,
  classifyPullRequest,
  imageProblems,
  materialProblems,
  missingMainChanges,
  statusProblems,
} from "./article-gate.mts";

const SERIES = "apps/web/src/content/articles/series";
const ARTICLE = `${SERIES}/post.md`;

void describe("article-gate", () => {
  let root;
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
      cwd: root,
      stdio: "pipe",
    });
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const commit = (path, text) => {
    write(path, text);
    git("add", path);
    git("commit", "-m", path);
  };
  const article = (status, embed) =>
    `---\ncontentId: post\n${status ? `status: ${status}\n` : ""}---\n\n${
      embed ? `\`\`\`playground\n${embed}\n\`\`\`\n` : "本文\n"
    }`;
  const project = (name) =>
    write(`${SERIES}/playground/${name}/playground.json`, JSON.stringify({ tool: "node" }));

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "article-gate-"));
    git("init", "-b", "main");
    commit("README.md", "a\n");
    git("branch", "develop");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  void test("pull request の種類を、向き先と出す元で分ける", () => {
    assert.equal(classifyPullRequest("main", "develop", true), "release");
    assert.equal(classifyPullRequest("main", "article/post", true), "article");
    assert.equal(classifyPullRequest("main", "feature/1", true), "unsupported");
    assert.equal(classifyPullRequest("main", "develop", false), "unsupported");
    assert.equal(classifyPullRequest("develop", "feature/1", true), "develop-target");
  });

  void test("main にだけある変更のファイルを返し、取り込んだ後とマージのコミットだけの差は返さない", () => {
    commit("fix.md", "fix\n");
    assert.deepEqual(missingMainChanges(root, "main", "develop"), ["fix.md"]);
    git("switch", "develop");
    git("merge", "--no-ff", "main", "-m", "sync");
    assert.deepEqual(missingMainChanges(root, "main", "develop"), []);
    git("switch", "main");
    git("merge", "--no-ff", "develop", "-m", "release");
    assert.deepEqual(missingMainChanges(root, "main", "develop"), []);
  });

  void test("pull request が変えたファイルは、削除を含む", () => {
    git("switch", "-c", "article/post", "main");
    commit(ARTICLE, article("published"));
    git("rm", "-q", "README.md");
    git("commit", "-m", "rm");
    assert.deepEqual(changedFiles(root, "main", "HEAD").sort(), ["README.md", ARTICLE]);
  });

  void test("status が published か archived でない記事を返す", () => {
    for (const status of ["published", "archived"]) {
      write(ARTICLE, article(status));
      assert.deepEqual(statusProblems(root, [ARTICLE]), []);
    }
    for (const status of ["draft", undefined]) {
      write(ARTICLE, article(status));
      assert.equal(statusProblems(root, [ARTICLE]).length, 1);
    }
    assert.deepEqual(statusProblems(root, [`${SERIES}/index.md`, `${SERIES}/deleted.md`]), []);
  });

  void test("記事が埋め込む教材が無いと、教材の名前を返す", () => {
    write(ARTICLE, article("published", "missing-one"));
    assert.deepEqual(materialProblems(root), [`${ARTICLE}: 埋め込む教材が無い: missing-one`]);
    project("missing-one");
    assert.deepEqual(materialProblems(root), []);
  });

  void test("公開する記事の教材だけ、配信元のイメージを確認する", async () => {
    project("server");
    const requested = [];
    const request = async (url) => {
      requested.push(url.pathname);
      return new Response("", { status: 404 });
    };
    const run = () => imageProblems(root, [ARTICLE], "https://shell.example", request);
    write(ARTICLE, article("archived", "server"));
    assert.deepEqual(await run(), []);
    write(ARTICLE, article("published", "server"));
    assert.equal((await run()).length, 1);
    assert.deepEqual(requested, ["/images/node/post.server.json"]);
    assert.deepEqual(
      await imageProblems(root, ["README.md"], "https://shell.example", request),
      [],
    );
  });

  void test("このリポジトリの記事は、教材と status の確認を通る", () => {
    const repository = fileURLToPath(new URL("../", import.meta.url));
    assert.deepEqual(materialProblems(repository), []);
    const files = execFileSync("git", ["ls-files", "apps/web/src/content"], {
      cwd: repository,
      encoding: "utf8",
    }).split("\n");
    assert.deepEqual(statusProblems(repository, files), []);
  });
});
