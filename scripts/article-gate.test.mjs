import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  fenceProblems,
  fileProblems,
  materialProblems,
  pullRequestProblems,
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
  const article = (status, body = "本文\n") =>
    `---\ncontentId: post\n${status ? `status: ${status}\n` : ""}---\n\n${body}`;
  const embed = (name) => `\`\`\`playground\n${name}\n\`\`\`\n`;
  const project = (name) =>
    write(`${SERIES}/playground/${name}/playground.json`, JSON.stringify({ tool: "node" }));
  const respond = (status) => async (url) =>
    new Response(
      JSON.stringify({ materialId: url.pathname.split("/").at(-1).replace(".json", "") }),
      {
        status,
      },
    );
  const check = (baseRef, headRef, { sameRepository = true, request = respond(200) } = {}) =>
    pullRequestProblems(
      { root, baseRef, headRef, sameRepository, base: baseRef, head: "HEAD", main: "main" },
      request,
    );
  const branch = (name, from = "main") => git("switch", "-c", name, from);

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "article-gate-"));
    git("init", "-b", "main");
    commit(ARTICLE, article("published"));
    git("branch", "develop");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  void test("観点 1: article/ のブランチが記事、画像、教材だけを変えると通る", async () => {
    branch("article/post");
    project("server");
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    commit(`${SERIES}/figure.png`, "png");
    commit("materials/articles/server/index.js", "1\n");
    assert.deepEqual(await check("main", "article/post"), []);
  });

  void test("観点 2: apps/ のコードや、許していない形式を変えると、ファイルの名前を返す", async () => {
    const paths = ["apps/web/src/pages/index.astro", `${SERIES}/figure.svg`, `${SERIES}/post.mdx`];
    branch("article/post");
    for (const path of paths) commit(path, "x\n");
    assert.deepEqual(
      await check("main", "article/post"),
      [...paths].sort().map((path) => `${path}: 記事の pull request では変えられないファイル`),
    );
  });

  void test("シンボリックリンクは返す", () => {
    const link = `${SERIES}/link.md`;
    symlinkSync("post.md", join(root, link));
    assert.deepEqual(fileProblems(root, [link]), [`${link}: 通常のファイルでない`]);
  });

  void test("観点 3: main にも pull request にも無い教材を埋め込むと、教材の名前を返す", async () => {
    branch("article/post");
    commit(ARTICLE, article("published", embed("missing-one")));
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}: 埋め込む教材が無い: missing-one`,
    ]);
  });

  void test("観点 4: main に develop に無い変更があると、取り込みを案内し、取り込んだ後とマージのコミットだけの差は通る", async () => {
    commit("fix.md", "fix\n");
    git("switch", "develop");
    const [problem] = await check("main", "develop");
    assert.match(problem, /先に main を .*取り込む.*fix\.md/);
    git("merge", "--no-ff", "main", "-m", "sync");
    assert.deepEqual(await check("main", "develop"), []);
    git("switch", "main");
    git("merge", "--no-ff", "develop", "-m", "release");
    git("switch", "develop");
    assert.deepEqual(await check("main", "develop"), []);
  });

  void test("観点 5: 一覧に無い言語のフェンスは、行の番号を返す", async () => {
    branch("article/post");
    commit(ARTICLE, article("published", "```ts\n1\n```\n\n```\n```\n\n```cobol\n```\n"));
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}:13: フェンスの言語 cobol は使えない`,
    ]);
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

  void test("article/ のブランチが下書きの記事を出すと失敗する", async () => {
    branch("article/post");
    commit(ARTICLE, article("draft"));
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}: status が published か archived でない`,
    ]);
  });

  void test("公開する記事の教材だけ、配信元のイメージを確認する", async () => {
    branch("article/post");
    project("server");
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    const [problem] = await check("main", "article/post", { request: respond(404) });
    assert.match(problem, /post\.server: .*HTTP 404/);
    commit(ARTICLE, article("archived", embed("server")));
    assert.deepEqual(await check("main", "article/post", { request: respond(404) }), []);
  });

  void test("develop 向けは、main だけが変えた記事を取り込まずに変えると失敗する", async () => {
    commit(ARTICLE, article("published", "main の修正\n"));
    branch("feature/1", "develop");
    commit("apps/web/src/pages/index.astro", "x\n");
    assert.deepEqual(await check("develop", "feature/1"), []);
    commit(ARTICLE, article("published", "古い本文の書き換え\n"));
    assert.deepEqual(await check("develop", "feature/1"), [
      `${ARTICLE}: main の変更を取り込んでいない。先に main を取り込む`,
    ]);
    git("merge", "--no-ff", "-X", "ours", "main", "-m", "sync");
    assert.deepEqual(await check("develop", "feature/1"), []);
  });

  void test("develop 向けは、develop が main より進んだ記事を変えても通る", async () => {
    git("switch", "develop");
    commit(ARTICLE, article("published", "develop の修正\n"));
    branch("feature/1", "develop");
    commit(ARTICLE, article("published", "続きの修正\n"));
    assert.deepEqual(await check("develop", "feature/1"), []);
  });

  void test("main 向けの develop と article/ でないブランチと、fork のブランチは失敗する", async () => {
    assert.equal((await check("main", "feature/1")).length, 1);
    assert.equal((await check("main", "develop", { sameRepository: false })).length, 1);
    assert.equal((await check("main", "article/x", { sameRepository: false })).length, 1);
  });

  void test("このリポジトリの記事と教材は、全ての確認を通る", () => {
    const repository = fileURLToPath(new URL("../", import.meta.url));
    const files = execFileSync("git", ["ls-files", "apps/web/src/content/articles"], {
      cwd: repository,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
    assert.deepEqual(fileProblems(repository, files), []);
    assert.deepEqual(fenceProblems(repository, files), []);
    assert.deepEqual(statusProblems(repository, files), []);
    assert.deepEqual(materialProblems(repository), []);
  });
});
