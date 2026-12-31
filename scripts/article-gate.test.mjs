import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  fileProblems,
  materialProblems,
  pullRequestProblems,
  statusProblems,
} from "./article-gate.mts";
import { computeNmId, sha256Hex } from "./unkernel-images.mts";

const SERIES = "apps/web/src/content/articles/series";
const ARTICLE = `${SERIES}/post.md`;
const RENAMED = `${SERIES}/renamed.md`;
const PNG = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
const AVIF = Buffer.from("\0\0\0\x18ftypmif1\0\0\0\0avifmiaf", "latin1");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
const LOCK = '{"lockfileVersion":3}\n';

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
  const lines = (first, last) => `${first}\n${"同じ行\n".repeat(20)}${last}\n`;
  const embed = (name) => `\`\`\`playground\n${name}\n\`\`\`\n`;
  const project = (name) => {
    write(`${SERIES}/playground/${name}/playground.json`, JSON.stringify({ tool: "node" }));
    write(`${SERIES}/playground/${name}/package-lock.json`, LOCK);
  };
  let origins;
  const respond =
    (status, lock = LOCK, answeredId) =>
    async (url) => {
      origins.push(url.origin);
      const materialId = answeredId ?? url.pathname.split("/").at(-1).replace(".json", "");
      const nmId = computeNmId(sha256Hex(Buffer.from(lock)), sha256Hex(Buffer.from("image"))).value;
      return new Response(JSON.stringify({ materialId, nmId }), { status });
    };
  const check = async (baseRef, headRef, options = {}) => {
    const { sameRepository = true, request = respond(200) } = options;
    const merges = baseRef === "develop" || headRef.startsWith("article/");
    const head = git("rev-parse", "HEAD").toString().trim();
    const current = git("branch", "--show-current").toString().trim();
    if (merges) {
      git("switch", "--detach", baseRef);
      git("merge", "--no-ff", head, "-m", "pull request");
    }
    try {
      return await pullRequestProblems(
        { root, baseRef, headRef, sameRepository, head, main: "main" },
        request,
      );
    } finally {
      if (merges) git("switch", current);
    }
  };
  const branch = (name, from = "main") => git("switch", "-c", name, from);

  beforeEach(() => {
    origins = [];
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
    commit(`${SERIES}/figure.png`, PNG);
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
    write(`${SERIES}/index.md`, "---\ntitle: series\n---\n");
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
    assert.deepEqual(origins, ["https://runtime-images.fukuemon.dev"]);
    commit(ARTICLE, article("archived", embed("server")));
    assert.deepEqual(await check("main", "article/post", { request: respond(404) }), []);
  });

  void test("develop 向けは、main だけが変えた記事を取り込まずに変えると失敗する", async () => {
    git("switch", "develop");
    commit(ARTICLE, article("published", lines("先頭", "末尾")));
    git("switch", "main");
    git("merge", "--no-ff", "develop", "-m", "release");
    commit(ARTICLE, article("published", lines("main の修正", "末尾")));
    branch("feature/1", "develop");
    commit("apps/web/src/pages/index.astro", "x\n");
    assert.deepEqual(await check("develop", "feature/1"), []);
    commit(ARTICLE, article("published", lines("先頭", "続きの修正")));
    assert.deepEqual(await check("develop", "feature/1"), [
      `${ARTICLE}: main の変更を取り込んでいない。先に main を取り込む`,
    ]);
    git("merge", "--no-ff", "main", "-m", "sync");
    assert.deepEqual(await check("develop", "feature/1"), []);
  });

  void test("develop 向けは、改名した後に main だけが変えた記事を、元の名前で変えても失敗する", async () => {
    git("switch", "develop");
    commit(ARTICLE, article("published", lines("先頭", "末尾")));
    git("switch", "main");
    git("merge", "--no-ff", "develop", "-m", "release");
    branch("feature/1", "develop");
    commit(ARTICLE, article("published", lines("先頭", "feature の修正")));
    git("switch", "main");
    git("mv", ARTICLE, RENAMED);
    git("commit", "-m", "rename");
    git("switch", "develop");
    git("merge", "--no-ff", "main", "-m", "sync");
    git("switch", "main");
    commit(RENAMED, article("published", lines("main の修正", "末尾")));
    git("switch", "feature/1");
    assert.deepEqual(await check("develop", "feature/1"), [
      `${RENAMED}: main の変更を取り込んでいない。先に main を取り込む`,
    ]);
  });

  void test("article/ は、main が改名した記事を元の名前で下書きにすると、新しい名前で失敗する", async () => {
    commit(ARTICLE, article("published", lines("先頭", "末尾")));
    branch("article/post");
    commit(ARTICLE, article("draft", lines("先頭", "末尾")));
    git("switch", "main");
    git("mv", ARTICLE, RENAMED);
    git("commit", "-m", "rename");
    git("switch", "article/post");
    assert.deepEqual(await check("main", "article/post"), [
      `${RENAMED}: status が published か archived でない`,
    ]);
  });

  void test("確認するコミットが pull request のマージでないと失敗する", async () => {
    const problems = (head) =>
      pullRequestProblems({
        root,
        baseRef: "develop",
        headRef: "feature/1",
        sameRepository: true,
        head,
        main: "main",
      });
    const expected = ["確認するコミットが、pull request のマージのコミットでない"];
    branch("feature/1", "develop");
    commit("a.md", "a\n");
    assert.deepEqual(await problems("HEAD"), expected);
    git("switch", "develop");
    git("merge", "--no-ff", "feature/1", "-m", "merge");
    assert.deepEqual(await problems("feature/1"), []);
    assert.deepEqual(await problems("main"), expected);
  });

  void test("教材だけを変える article/ も、配信元のイメージを確認する", async () => {
    project("server");
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    branch("article/post");
    commit(`${SERIES}/playground/server/index.js`, "1\n");
    const [problem] = await check("main", "article/post", { request: respond(404) });
    assert.match(problem, /post\.server: .*HTTP 404/);
  });

  void test("脚注の中の playground の埋め込みは、本文と同じ名前でも行の番号を返す", async () => {
    branch("article/post");
    project("server");
    git("add", ".");
    const footnote = "本文[^a]\n\n[^a]: 注\n\n    ```playground\n    server\n    ```\n";
    commit(ARTICLE, article("published", `${embed("server")}\n${footnote}`));
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}:14: サイトが表示できない場所にある埋め込み: server`,
    ]);
  });

  void test("教材の置き場は、記事のルートかシリーズの直下の、埋め込みの名前のディレクトリだけにする", () => {
    const articles = "apps/web/src/content/articles";
    const allowed = [`${articles}/playground/demo/file.ts`, `${SERIES}/playground/demo/a/b.ts`];
    const denied = [
      `${articles}/a/b/playground/demo/file.ts`,
      `${SERIES}/playground/Demo_1/file.ts`,
      `${SERIES}/playground/file.ts`,
      `${articles}/a/b/playground/demo/note.md`,
      `${SERIES}/playground/Demo_1/note.md`,
      `${SERIES}/playground/note.md`,
      `${SERIES}/playground/Demo_1/shot.png`,
    ];
    assert.deepEqual(
      fileProblems(root, [...allowed, ...denied]),
      denied.map((path) => `${path}: 記事の pull request では変えられないファイル`),
    );
  });

  void test("画像の拡張子で中身の形式が違うファイルは返し、教材の置き場は限らない", async () => {
    const images = {
      "a.png": PNG,
      "a.jpg": Buffer.from([0xff, 0xd8, 0xff]),
      "a.jpeg": Buffer.from([0xff, 0xd8, 0xff]),
      "a.gif": "GIF89a",
      "a.webp": "RIFF0000WEBP",
      "a.avif": AVIF,
    };
    branch("article/post");
    for (const [name, bytes] of Object.entries(images)) commit(`${SERIES}/${name}`, bytes);
    commit(`${SERIES}/playground/demo/broken.png`, SVG);
    commit("materials/articles/broken.png", SVG);
    assert.deepEqual(await check("main", "article/post"), []);
    const wrong = Object.keys(images).map((name) => `${SERIES}/wrong-${name}`);
    for (const path of wrong) commit(path, SVG);
    assert.deepEqual(
      await check("main", "article/post"),
      wrong.sort().map((path) => `${path}: 中身が拡張子の画像の形式でない`),
    );
  });

  void test("記事が参照する画像は、実在する png などだけを通す", async () => {
    branch("article/post");
    commit(`${SERIES}/a b.png`, PNG);
    commit(`${SERIES}/playground/demo/a.svg`, SVG);
    commit(`${SERIES}/playground/demo/fake.png`, SVG);
    const passing = [
      "![a](<./a b.png>)",
      "![a](a%20b.png?x#y)",
      "![a](https://example.com/a.svg)",
      "![a](//example.com/a.svg)",
      "![a](/a.svg)",
    ];
    commit(ARTICLE, article("published", `${passing.join("\n")}\n`));
    assert.deepEqual(await check("main", "article/post"), []);
    const failing = [
      "![a](playground/demo/a.svg)",
      "![a][ref]",
      "![a](./none.png)",
      "![a](data:image/svg+xml,x)",
      "![a](%.png)",
      "",
      "[ref]: playground/demo/fake.png",
    ];
    commit(ARTICLE, article("published", `${failing.join("\n")}\n`));
    const unusable = "png、jpeg、webp、avif、gif でない画像は使えない";
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}:6: ${unusable}: playground/demo/a.svg`,
      `${ARTICLE}:7: ${unusable}: playground/demo/fake.png`,
      `${ARTICLE}:8: 画像の参照先が無い: ./none.png`,
      `${ARTICLE}:9: svg の画像は使えない`,
      `${ARTICLE}:10: 画像の参照先を読めない: %.png`,
    ]);
  });

  void test("変えていない本文は、この pull request が変えるか消した画像の参照だけを確かめる", async () => {
    const image = `${SERIES}/playground/demo/shot.png`;
    const figure = `${SERIES}/figure.png`;
    write(image, PNG);
    write(figure, PNG);
    write(`${SERIES}/index.md`, "---\ntitle: series\n---\n\n![a](figure.png)\n");
    const body = "![a](playground/demo/shot.png)\n![b](figure.png)\n![c](none.png)\n";
    write(ARTICLE, article("published", body));
    git("add", ".");
    git("commit", "-m", "images");
    branch("article/post");
    commit(`${SERIES}/playground/demo/unused.png`, SVG);
    assert.deepEqual(await check("main", "article/post"), []);
    write(image, SVG);
    git("add", image);
    git("rm", figure);
    git("commit", "-m", "images");
    assert.deepEqual(await check("main", "article/post"), [
      `${SERIES}/index.md:5: 画像の参照先が無い: figure.png`,
      `${ARTICLE}:6: png、jpeg、webp、avif、gif でない画像は使えない: playground/demo/shot.png`,
      `${ARTICLE}:7: 画像の参照先が無い: figure.png`,
    ]);
  });

  void test("既にある教材を新しく参照する記事だけの article/ も、配信元のイメージを確認する", async () => {
    project("server");
    git("add", ".");
    git("commit", "-m", "material");
    branch("article/post");
    commit(ARTICLE, article("published", embed("server")));
    const [problem] = await check("main", "article/post", { request: respond(404) });
    assert.match(problem, /post\.server: .*HTTP 404/);
  });

  void test("教材の package-lock.json が無いと失敗する", async () => {
    branch("article/post");
    write(`${SERIES}/playground/server/playground.json`, JSON.stringify({ tool: "node" }));
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    assert.deepEqual(await check("main", "article/post"), [
      `post.server: ${SERIES}/playground/server/package-lock.json が無い`,
    ]);
  });

  void test("配信元の起点 JSON の materialId が違うと失敗する", async () => {
    branch("article/post");
    project("server");
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    const request = respond(200, LOCK, "post.other");
    assert.deepEqual(await check("main", "article/post", { request }), [
      "post.server: https://runtime-images.fukuemon.dev のイメージを使えない: materialId が違う: post.other。先に教材 server のイメージを配置する",
    ]);
  });

  void test("diff のフェンスは、meta の lang の言語も確かめる", async () => {
    branch("article/post");
    const fence = (meta) => `\`\`\`diff ${meta}\n\`\`\`\n`;
    const passing = ['lang="ts"', 'title="lang=cobol"', "lang=go"].map(fence).join("");
    commit(ARTICLE, article("published", passing));
    assert.deepEqual(await check("main", "article/post"), []);
    const failing = ['lang="cobol"', "LANG='ada'", "Lang=perl"].map(fence).join("");
    commit(ARTICLE, article("published", failing));
    assert.deepEqual(await check("main", "article/post"), [
      `${ARTICLE}:6: フェンスの言語 cobol は使えない`,
      `${ARTICLE}:8: フェンスの言語 ada は使えない`,
      `${ARTICLE}:10: フェンスの言語 perl は使えない`,
    ]);
  });

  void test("develop 向けは、develop が main より進んだ記事を変えても通る", async () => {
    git("switch", "develop");
    commit(ARTICLE, article("published", "develop の修正\n"));
    branch("feature/1", "develop");
    commit(ARTICLE, article("published", "続きの修正\n"));
    assert.deepEqual(await check("develop", "feature/1"), []);
  });

  void test("main 向けの develop と article/ でないブランチと、fork のブランチは失敗する", async () => {
    const expected = [
      "main への pull request は、このリポジトリの develop か article/ のブランチから出す",
    ];
    branch("article/x");
    commit(ARTICLE, article("published", "fork の修正\n"));
    assert.deepEqual(await check("main", "feature/1"), expected);
    assert.deepEqual(await check("main", "develop", { sameRepository: false }), expected);
    assert.deepEqual(await check("main", "article/x", { sameRepository: false }), expected);
  });

  void test("教材の package-lock.json と配信元のイメージの ID が合えば通り、違えば失敗する", async () => {
    branch("article/post");
    project("server");
    git("add", ".");
    commit(ARTICLE, article("published", embed("server")));
    assert.deepEqual(await check("main", "article/post"), []);
    const [problem, ...rest] = await check("main", "article/post", {
      request: respond(200, "old\n"),
    });
    assert.match(
      problem,
      /^post\.server: .*package-lock\.json .*先に教材 server のイメージを配置する$/,
    );
    assert.deepEqual(rest, []);
  });

  void test("本文のブロック、文の途中、脚注、表、箇条書き、引用の HTML は行の番号を返す", async () => {
    branch("article/post");
    const body = [
      "<div>a</div>",
      "",
      "文<br>途中",
      "",
      "本文[^a]",
      "",
      "[^a]: 注<sup>1</sup>",
      "",
      "| <kbd>x |",
      "| --- |",
      "",
      "- <span>y",
      "",
      "> <!-- c -->",
      "> <p>z</p>",
      "",
      "<!-- c --><img src=x>",
      "",
      "<!-- c --!><img src=x> -->",
    ];
    commit(ARTICLE, article("published", `${body.join("\n")}\n`));
    const problem = (line) => `${ARTICLE}:${line}: HTML は書けない（コメントだけは書ける）`;
    assert.deepEqual(
      await check("main", "article/post"),
      [6, 8, 12, 14, 17, 20, 22, 24].map(problem),
    );
  });

  void test("コードの中の HTML、コメントだけ、frontmatter、playground の下の HTML は通す", async () => {
    branch("article/post");
    const body =
      "```html\n<div></div>\n```\n\n`<div>` と<!-- c -->\n\n<!--\n複数行\n--> <!-- 2 -->\n";
    commit(ARTICLE, `---\ncontentId: post\nstatus: published\ntitle: "<b>"\n---\n\n${body}`);
    commit(`${SERIES}/playground/demo/note.md`, "<div></div>\n");
    assert.deepEqual(await check("main", "article/post"), []);
    commit(`${SERIES}/index.md`, "---\ntitle: series\n---\n\n<div></div>\n");
    assert.deepEqual(await check("main", "article/post"), [
      `${SERIES}/index.md:5: HTML は書けない（コメントだけは書ける）`,
    ]);
  });

  void test("実行の権限が付いたファイルは通す", async () => {
    branch("article/post");
    write(`${SERIES}/figure.png`, PNG);
    write(`${SERIES}/playground/demo/run.sh`, "#!/bin/sh\n");
    chmodSync(join(root, `${SERIES}/figure.png`), 0o755);
    chmodSync(join(root, `${SERIES}/playground/demo/run.sh`), 0o755);
    git("add", ".");
    git("commit", "-m", "executable");
    assert.match(git("ls-files", "-s", "apps").toString(), /^100755 [^]*^100755 /m);
    assert.deepEqual(await check("main", "article/post"), []);
  });

  void test("article/ は、記事とその画像を消すだけでも通る", async () => {
    write(`${SERIES}/figure.png`, PNG);
    write(ARTICLE, article("published", "![a](figure.png)\n"));
    write(RENAMED, article("published"));
    git("add", ".");
    git("commit", "-m", "image");
    branch("article/post");
    git("rm", ARTICLE, `${SERIES}/figure.png`);
    git("commit", "-m", "delete");
    assert.deepEqual(await check("main", "article/post"), []);
  });

  void test("develop 向けは、sync/ のブランチが main の記事の変更を取り込むと通る", async () => {
    commit(ARTICLE, article("published", "main の修正\n"));
    branch("sync/main", "develop");
    git("merge", "--no-ff", "main", "-m", "sync");
    assert.deepEqual(await check("develop", "sync/main"), []);
  });

  void test("このリポジトリの記事が埋め込む教材は、全てある", () => {
    const repository = fileURLToPath(new URL("../", import.meta.url));
    assert.deepEqual(materialProblems(repository), []);
  });
});
