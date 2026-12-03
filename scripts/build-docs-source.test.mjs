import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildSource, GITHUB_REPO, GITHUB_REF } from "./build-docs-source.mjs";

const blob = (path) => `${GITHUB_REPO}/blob/${GITHUB_REF}/${path}`;
const tree = (path) => `${GITHUB_REPO}/tree/${GITHUB_REF}/${path}`;

describe("buildSource", () => {
  let root;
  const write = (path, body) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  const link = (path, target) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    symlinkSync(target, join(root, path));
  };
  const read = (path) => readFileSync(join(root, ".docs-source", path), "utf8");

  before(() => {
    root = mkdtempSync(join(tmpdir(), "build-docs-source-"));
    write("context/testing.md", "# testing\n");
    write("context/domain/a.md", "# a\n");
    write(
      "apps/web/adr/0006-gate.md",
      "# ADR-0006\n\n[ルートの ADR-0001](../../../docs/adr/0001-root.md)\n",
    );
    write(
      "apps/web/DesignDoc.md",
      [
        "# web",
        "[ADR-0006](adr/0006-gate.md#決定)",
        "[テスト](../../context/testing.md)",
        "[領域](../../context/domain/)",
        "[コード](src/index.ts#L3)",
        "[無い](missing.md)",
        "[外](https://example.com/a.md)",
        "[見出し](#見出し)",
        "[`e2e/` の置き場](../../docs/adr/0001-root.md)",
        "`[コードスパン](adr/0006-gate.md)`",
        "```md",
        "[フェンス](adr/0006-gate.md)",
        "```",
        "[参照]: adr/0006-gate.md",
        "",
      ].join("\n"),
    );
    write("apps/web/src/index.ts", "export {};\n");
    write("docs/adr/0001-root.md", "# ADR-0001\n");
    write("context/a b.md", "# a b\n");
    write(
      "docs/PRD.md",
      [
        "[apps/web の ADR-0006](../apps/web/adr/0006-gate.md)",
        "[全体](design/DesignDoc.md)",
        "[設計の文書](design/)",
        "[テスト](<../context/testing.md>)",
        "[空白](../context/a%20b.md)",
        "[^1]: ../context/testing.md",
        "",
      ].join("\n"),
    );
    write("docs/adr/index.md", "[apps/web の ADR-0006](apps/web/0006-gate.md)\n");
    write("docs/design/DesignDoc.md", "[web の Design Doc](../../apps/web/DesignDoc.md#構成)\n");
    write("docs/.nav.yml", "nav: []\n");
    link("docs/design/apps/web.md", "../../../apps/web/DesignDoc.md");
    link("docs/adr/apps/web/0006-gate.md", "../../../../apps/web/adr/0006-gate.md");
    buildSource(root);
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  test("docs/ の文書から単位の ADR の実体へのリンクを、載せた位置へ書き換える", () => {
    assert.match(read("PRD.md"), /\]\(adr\/apps\/web\/0006-gate\.md\)/);
  });

  test("docs/ の中の文書どうしのリンクは変えない", () => {
    assert.match(read("PRD.md"), /\]\(design\/DesignDoc\.md\)/);
  });

  test("docs/ の下のシンボリックリンクのパスを指すリンクは変えない", () => {
    assert.match(read("adr/index.md"), /\]\(apps\/web\/0006-gate\.md\)/);
  });

  test("載せたディレクトリへのリンクは、載せた位置の相対パスにする", () => {
    assert.match(read("PRD.md"), /\[設計の文書\]\(design\/\)/);
  });

  test("<> で囲んだリンク先と、空白をエンコードしたパスを書き換える", () => {
    const body = read("PRD.md");
    assert.ok(body.includes(`[テスト](<${blob("context/testing.md")}>)`));
    assert.ok(body.includes(`[空白](${blob("context/a%20b.md")})`));
  });

  test("脚注の定義は書き換えない", () => {
    assert.match(read("PRD.md"), /^\[\^1\]: \.\.\/context\/testing\.md$/m);
  });

  test("Design Doc の実体へのリンクを、アンカーを残して載せた位置へ書き換える", () => {
    assert.match(read("design/DesignDoc.md"), /\]\(apps\/web\.md#構成\)/);
  });

  describe("シンボリックリンクで載せた文書の中のリンク", () => {
    test("単位の ADR へのリンクを、載せた位置へ書き換える", () => {
      assert.match(
        read("design/apps/web.md"),
        /\[ADR-0006\]\(\.\.\/\.\.\/adr\/apps\/web\/0006-gate\.md#決定\)/,
      );
    });

    test("リンクの文字にコードスパンがあっても書き換える", () => {
      assert.match(
        read("design/apps/web.md"),
        /\[`e2e\/` の置き場\]\(\.\.\/\.\.\/adr\/0001-root\.md\)/,
      );
    });

    test("参照の定義を書き換える", () => {
      assert.match(
        read("design/apps/web.md"),
        /^\[参照\]: \.\.\/\.\.\/adr\/apps\/web\/0006-gate\.md$/m,
      );
    });

    test("載せた単位の ADR からルートの ADR へのリンクを書き換える", () => {
      assert.match(read("adr/apps/web/0006-gate.md"), /\]\(\.\.\/\.\.\/0001-root\.md\)/);
    });
  });

  describe("載せていないファイルへのリンク", () => {
    test("ファイルは GitHub の blob の URL にする", () => {
      assert.ok(read("design/apps/web.md").includes(`[テスト](${blob("context/testing.md")})`));
    });

    test("ディレクトリは GitHub の tree の URL にする", () => {
      assert.ok(read("design/apps/web.md").includes(`[領域](${tree("context/domain")})`));
    });

    test("行のアンカーを残す", () => {
      assert.ok(
        read("design/apps/web.md").includes(`[コード](${blob("apps/web/src/index.ts")}#L3)`),
      );
    });
  });

  test("実在しないリンク先、外の URL、ページの中のアンカーは変えない", () => {
    const body = read("design/apps/web.md");
    assert.ok(body.includes("[無い](missing.md)"));
    assert.ok(body.includes("[外](https://example.com/a.md)"));
    assert.ok(body.includes("[見出し](#見出し)"));
  });

  test("コードスパンとコードのブロックの中は変えない", () => {
    const body = read("design/apps/web.md");
    assert.ok(body.includes("`[コードスパン](adr/0006-gate.md)`"));
    assert.ok(body.includes("[フェンス](adr/0006-gate.md)"));
  });

  test("Markdown でないファイルとドットで始まるファイルも写す", () => {
    assert.equal(read(".nav.yml"), "nav: []\n");
  });

  test("docs/ から消えたファイルを、写しからも消す", () => {
    write("docs/old.md", "# old\n");
    buildSource(root);
    rmSync(join(root, "docs/old.md"));
    buildSource(root);
    assert.throws(() => read("old.md"), /ENOENT/);
  });
});
