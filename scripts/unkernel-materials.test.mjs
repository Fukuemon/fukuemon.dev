import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  assertListedMaterial,
  findMaterialProblems,
  listUnkernelMaterials,
  selectServedMaterials,
} from "./unkernel-materials.mts";

const ARTICLES = "apps/web/src/content/articles/series";
const LOCKS = "apps/playground/src/domain/locks";

void describe("unkernel の教材の一覧", () => {
  let root;
  const write = (path, text = "{}") => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const article = (file, contentId, status, names) => {
    const fences = names.map((name) => `\`\`\`playground\n${name}\n\`\`\`\n`).join("\n");
    write(
      `${ARTICLES}/${file}.md`,
      `---\ncontentId: ${contentId}\n${status ? `status: ${status}\n` : ""}---\n\n${fences}`,
    );
  };
  const project = (name, tool = "node") => {
    write(`${ARTICLES}/playground/${name}/playground.json`, JSON.stringify({ tool }));
    write(`${ARTICLES}/playground/${name}/package-lock.json`);
  };
  const source = () => ({ root, sampleIds: ["sample"] });
  const ids = () => listUnkernelMaterials(source()).map((material) => material.materialId);

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "unkernel-materials-"));
    write(`${LOCKS}/sample/package-lock.json`);
    for (const name of ["published-one", "draft-one", "archived-one"]) project(name);
    project("sql-one", "sql");
    article("a", "post-a", "published", ["published-one", "sql-one"]);
    article("b", "post-b", undefined, ["draft-one"]);
    article("c", "post-c", "archived", ["archived-one"]);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  void test("ID は記事のディレクトリ名でなく contentId から作り、Node の埋め込みだけを並べる", () => {
    assert.deepEqual(ids(), ["sample", "post-a.published-one", "post-b.draft-one"]);
    assert.equal(
      listUnkernelMaterials(source())[1].lockPath,
      `${ARTICLES}/playground/published-one/package-lock.json`,
    );
    assert.deepEqual(findMaterialProblems(source()), []);
  });

  void test("materials/samples にあるサンプルは、そこの lock を指し、無ければ欠落にする", () => {
    write("materials/samples/sample/package-lock.json");
    rmSync(join(root, `${LOCKS}/sample`), { recursive: true });
    assert.equal(
      listUnkernelMaterials(source())[0].lockPath,
      "materials/samples/sample/package-lock.json",
    );
    assert.deepEqual(findMaterialProblems(source()), []);
    rmSync(join(root, "materials/samples/sample/package-lock.json"));
    assert.match(findMaterialProblems(source())[0], /sample の lock が無い: materials\//);
  });

  void test("status が無い記事は draft にし、archived の記事は一覧に含めない", () => {
    assert.deepEqual(
      listUnkernelMaterials(source()).map((material) => material.status),
      ["published", "published", "draft"],
    );
  });

  void test("配信元の確認は、デフォルトで published だけを選び、includeDrafts で draft を足す", () => {
    const served = (includeDrafts) =>
      selectServedMaterials(listUnkernelMaterials(source()), includeDrafts).map(
        (material) => material.materialId,
      );
    assert.deepEqual(served(false), ["sample", "post-a.published-one"]);
    assert.deepEqual(served(true), ["sample", "post-a.published-one", "post-b.draft-one"]);
  });

  void test("本番の配信元の確認は、サンプル記事の教材を選ばず、dev の確認は選ぶ", () => {
    const embed = (dir) => ({ articlePath: `apps/web/src/content/articles/${dir}/a.md` });
    const materials = [
      { materialId: "sample-article", status: "published", embed: embed("article-elements") },
      { materialId: "article", status: "published", embed: embed("article-elements-real") },
      { materialId: "sample", status: "published" },
    ];
    const served = (includeDrafts) =>
      selectServedMaterials(materials, includeDrafts).map((material) => material.materialId);
    assert.deepEqual(served(false), ["article", "sample"]);
    assert.deepEqual(served(true), ["sample-article", "article", "sample"]);
  });

  void test("一覧に無い教材の ID を拒む", () => {
    const materials = listUnkernelMaterials(source());
    assert.doesNotThrow(() => assertListedMaterial(materials, "post-a.published-one"));
    for (const id of ["series.published-one", "post-c.archived-one"])
      assert.throws(() => assertListedMaterial(materials, id), /教材の一覧に無い/);
  });

  void test("lock の欠落を検出する", () => {
    rmSync(join(root, `${ARTICLES}/playground/published-one/package-lock.json`));
    rmSync(join(root, `${LOCKS}/sample/package-lock.json`));
    const problems = findMaterialProblems(source());
    assert.equal(problems.length, 2);
    assert.match(problems[0], /sample の lock が無い/);
    assert.match(problems[1], /post-a\.published-one の lock が無い/);
  });

  void test("一覧に無い locks のディレクトリを検出する", () => {
    write(`${LOCKS}/stray/package-lock.json`);
    assert.deepEqual(findMaterialProblems(source()), [
      `一覧に無い locks のディレクトリ: ${LOCKS}/stray`,
    ]);
  });

  void test("ID の重なりと、どの記事も埋め込まない Node のプロジェクトを検出する", () => {
    article("d", "post-a", "published", ["published-one"]);
    project("orphan");
    assert.deepEqual(findMaterialProblems(source()), [
      "教材の ID が重なっている: post-a.published-one",
      `どの記事も埋め込まない Node のプロジェクト: ${ARTICLES}/playground/orphan`,
    ]);
  });

  void test("archived の記事だけの lock 欠落は、整合検査の対象外になり、未参照にもしない", () => {
    rmSync(join(root, `${ARTICLES}/playground/archived-one/package-lock.json`));
    assert.deepEqual(ids(), ["sample", "post-a.published-one", "post-b.draft-one"]);
    assert.deepEqual(findMaterialProblems(source()), []);
  });

  void test("selectServedMaterials は archived を直接渡しても除外する", () => {
    const direct = [
      { materialId: "pub", lockPath: "a", status: "published" },
      { materialId: "drf", lockPath: "b", status: "draft" },
      { materialId: "arc", lockPath: "c", status: "archived" },
    ];
    assert.deepEqual(
      selectServedMaterials(direct, false).map((material) => material.materialId),
      ["pub"],
    );
    assert.deepEqual(
      selectServedMaterials(direct, true).map((material) => material.materialId),
      ["pub", "drf"],
    );
  });

  void test("引用符付きの status キーも Astro と同じく published として読む", () => {
    project("quoted-one");
    write(
      `${ARTICLES}/quoted.md`,
      '---\n"contentId": "post-quoted"\n"status": published\n---\n\n```playground\nquoted-one\n```\n',
    );
    const materials = listUnkernelMaterials(source());
    const found = materials.find((material) => material.materialId === "post-quoted.quoted-one");
    assert.equal(found?.status, "published");
    assert.ok(
      selectServedMaterials(materials, false).some(
        (material) => material.materialId === "post-quoted.quoted-one",
      ),
    );
  });

  void test("status が空文字または未知の値のときは例外にする", () => {
    project("bad-status");
    for (const statusLine of ['status: ""', "status: unknown"]) {
      write(
        `${ARTICLES}/bad.md`,
        `---\ncontentId: post-bad\n${statusLine}\n---\n\n\`\`\`playground\nbad-status\n\`\`\`\n`,
      );
      assert.throws(() => listUnkernelMaterials(source()), /status を読めない/);
    }
  });
});

void describe("build-unkernel-images.mts の --material-id", () => {
  void test("一覧に無い ID は、入力を読む前に終了コード 1 で拒む", () => {
    const options = [
      "out",
      "unkernel-version",
      "pruned",
      "nm-pb",
      "kernel-wasm",
      "package-lock",
      "apk-installed",
      "third-party",
      "alpine-release",
      "node-modules",
    ].flatMap((name) => [`--${name}`, "unused"]);
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            join(import.meta.dirname, "build-unkernel-images.mts"),
            ...options,
            "--material-id",
            "article-elements.node-server",
          ],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        ),
      (error) => error.status === 1 && /教材の一覧に無い --material-id/.test(error.stderr),
    );
  });
});
