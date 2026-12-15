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
        "[属性付きリンク](adr/0006-gate.md){ .external }",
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

    test("attr_list の属性を残したままリンク先を書き換える", () => {
      assert.match(
        read("design/apps/web.md"),
        /\[属性付きリンク\]\(\.\.\/\.\.\/adr\/apps\/web\/0006-gate\.md\)\{ \.external \}/,
      );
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

describe("buildSource のタブ用追加 CSS", () => {
  const makeTabs = (count, prefix = "状態") =>
    Array.from({ length: count }, (_, i) => `=== "${prefix} ${i + 1}"\n\n    中身 ${i + 1}\n`).join(
      "\n",
    );

  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), "build-docs-source-tabs-"));
    const write = (path, body) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), body);
    };
    const link = (path, target) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      symlinkSync(target, join(root, path));
    };
    const read = (path) => readFileSync(join(root, ".docs-source", path), "utf8");
    return {
      root,
      write,
      link,
      read,
      cleanup: () => rmSync(root, { recursive: true, force: true }),
    };
  };

  test("最大のタブ数が 20 以下のときでも、stylesheets/tabbed-extra.css を書き出し 21 番目以降の規則を入れない", () => {
    const env = setup();
    try {
      env.write("docs/index.md", makeTabs(20));
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.doesNotMatch(css, /nth-child\(21\)/);
    } finally {
      env.cleanup();
    }
  });

  test("21 個以上の連続したタブがあるとき、21 番目から最大数までの表示・選択ラベル・no-js と dialog の枠線・focus-visible・print の規則を正しい組で生成する", () => {
    const env = setup();
    try {
      env.write("docs/screen.md", makeTabs(22));
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      const expected = [
        ".md-typeset .tabbed-set > input:nth-child(21):checked ~ .tabbed-content > :nth-child(21),",
        ".md-typeset .tabbed-set > input:nth-child(22):checked ~ .tabbed-content > :nth-child(22) {",
        "  display: block;",
        "}",
        "",
        "@media screen {",
        "  .md-typeset .tabbed-set > input:nth-child(21):checked ~ .tabbed-labels > :nth-child(21),",
        "  .md-typeset .tabbed-set > input:nth-child(22):checked ~ .tabbed-labels > :nth-child(22) {",
        "    font-weight: 500;",
        "    color: var(--md-default-fg-color);",
        "  }",
        "",
        "  .md-typeset .no-js .tabbed-set > input:nth-child(21):checked ~ .tabbed-labels > :nth-child(21),",
        '  .md-typeset [role="dialog"] .tabbed-set > input:nth-child(21):checked ~ .tabbed-labels > :nth-child(21),',
        "  .no-js .md-typeset .tabbed-set > input:nth-child(21):checked ~ .tabbed-labels > :nth-child(21),",
        '  [role="dialog"] .md-typeset .tabbed-set > input:nth-child(21):checked ~ .tabbed-labels > :nth-child(21),',
        "  .md-typeset .no-js .tabbed-set > input:nth-child(22):checked ~ .tabbed-labels > :nth-child(22),",
        '  .md-typeset [role="dialog"] .tabbed-set > input:nth-child(22):checked ~ .tabbed-labels > :nth-child(22),',
        "  .no-js .md-typeset .tabbed-set > input:nth-child(22):checked ~ .tabbed-labels > :nth-child(22),",
        '  [role="dialog"] .md-typeset .tabbed-set > input:nth-child(22):checked ~ .tabbed-labels > :nth-child(22) {',
        "    border-color: var(--md-default-fg-color);",
        "  }",
        "}",
        "",
        ".md-typeset .tabbed-set > input:nth-child(21).focus-visible ~ .tabbed-labels > :nth-child(21),",
        ".md-typeset .tabbed-set > input:nth-child(22).focus-visible ~ .tabbed-labels > :nth-child(22) {",
        "  color: var(--md-accent-fg-color);",
        "}",
        "",
        "@media print {",
        "  .md-typeset .tabbed-labels > label:nth-child(21),",
        "  .md-typeset .tabbed-block:nth-child(21) {",
        "    order: 21;",
        "  }",
        "  .md-typeset .tabbed-labels > label:nth-child(22),",
        "  .md-typeset .tabbed-block:nth-child(22) {",
        "    order: 22;",
        "  }",
        "}",
        "",
      ].join("\n");
      assert.equal(css, expected);
    } finally {
      env.cleanup();
    }
  });

  test("複数の文書とシンボリックリンクで載せた文書のうち、最大の連続タブ数を使う", () => {
    const env = setup();
    try {
      env.write("docs/small.md", makeTabs(5));
      env.write("apps/example/DesignDoc.md", makeTabs(24));
      env.link("docs/design/example.md", "../../apps/example/DesignDoc.md");
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has24: css.includes("nth-child(24)"),
          has25: css.includes("nth-child(25)"),
        },
        { has24: true, has25: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("コードフェンスの中のタブ記法を数えない（バッククォート、チルダ、ネスト、タブ内のフェンス）", () => {
    const env = setup();
    try {
      const md = [
        "```md",
        makeTabs(25, "バッククォート"),
        "```",
        "",
        "~~~md",
        makeTabs(25, "チルダ"),
        "~~~",
        "",
        "````md",
        "```md",
        "```",
        makeTabs(25, "ネスト"),
        "````",
        "",
        '=== "実タブ 1"',
        "",
        "    ```md",
        '    === "偽タブ 1"',
        '    === "偽タブ 2"',
        "    ```",
        "",
        '=== "実タブ 2"',
        "",
        "    中身 2",
        "",
      ].join("\n");
      env.write("docs/fences.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.doesNotMatch(css, /nth-child\(21\)/);
    } finally {
      env.cleanup();
    }
  });

  test("タブの中身にコードフェンスがあっても外側のタブグループを切らず、===+ も数える", () => {
    const env = setup();
    try {
      const md = [
        '===+ "状態 1"',
        "",
        "    ```md",
        '    === "偽タブ"',
        "    ```",
        "",
        makeTabs(20, "続き"),
      ].join("\n");
      env.write("docs/tab-with-fence.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has21: css.includes("nth-child(21)"),
          has22: css.includes("nth-child(22)"),
        },
        { has21: true, has22: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("途切れた別のタブグループを合算せず、強制区切りの ===! も別グループとして数える", () => {
    const env = setup();
    try {
      const md = [
        makeTabs(15, "前半"),
        "## 区切りの見出し",
        "",
        makeTabs(15, "後半"),
        '===! "強制区切り 1"',
        "",
        "    中身",
        "",
        makeTabs(10, "区切り後"),
      ].join("\n");
      env.write("docs/split.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.doesNotMatch(css, /nth-child\(21\)/);
    } finally {
      env.cleanup();
    }
  });

  test("再ビルドしても removeStale が stylesheets/tabbed-extra.css を消さず、タブ数の変化に合わせて更新する", () => {
    const env = setup();
    try {
      env.write("docs/a.md", makeTabs(23));
      buildSource(env.root);
      const first = env.read("stylesheets/tabbed-extra.css");
      env.write("docs/a.md", makeTabs(21));
      buildSource(env.root);
      const second = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          firstHas23: first.includes("nth-child(23)"),
          secondHas21: second.includes("nth-child(21)"),
          secondHas22: second.includes("nth-child(22)"),
        },
        { firstHas23: true, secondHas21: true, secondHas22: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("U+2028 と U+2029 を含む行があっても例外を出さず、21 番目以降のタブを集計する", () => {
    const env = setup();
    try {
      const md = [
        "```md\u2028info",
        '=== "フェンス内"',
        "```",
        "",
        "本文\u2028段落\u2029区切り",
        "",
        '=== "区切り\u2028付き\u2029タブ"',
        "",
        "    中身\u2028行\u2029続き",
        "",
        makeTabs(21, "後続"),
      ].join("\n");
      env.write("docs/separators.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has22: css.includes("nth-child(22)"),
          has23: css.includes("nth-child(23)"),
        },
        { has22: true, has23: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("引用の中の 45 タブを 45 として集計し、引用内の閉じたコードフェンスは除外する", () => {
    const env = setup();
    try {
      const quotedFence = [
        "> ```md",
        ...Array.from({ length: 50 }, (_, i) => `> === "偽 ${i + 1}"\n>\n>     中身\n>`),
        "> ```",
      ].join("\n");
      const quotedTabs = Array.from(
        { length: 45 },
        (_, i) => `> === "引用 ${i + 1}"\n>\n>     中身 ${i + 1}\n>`,
      ).join("\n");
      env.write("docs/blockquote.md", `${quotedFence}\n\n区切り\n\n${quotedTabs}\n`);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("=== の直後が水平タブの 45 タブを 45 として集計する", () => {
    const env = setup();
    try {
      const htabTabs = Array.from(
        { length: 45 },
        (_, i) => `===\t"タブ ${i + 1}"\n\n\t中身 ${i + 1}\n`,
      ).join("\n");
      env.write("docs/htab.md", htabTabs);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("直前に 4 字下げの閉じないバッククォート 3 個があっても、後続の 45 タブを 45 として集計する", () => {
    const env = setup();
    try {
      const md = `    \`\`\`\n\n${makeTabs(45, "後続")}`;
      env.write("docs/unclosed-indented-fence.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("先頭の 4 字下げバッククォート 3 個と末尾タブ内の 4 字下げ JS フェンスを誤対応させず 45 タブを集計する", () => {
    const env = setup();
    try {
      const md = [
        "    ```",
        "",
        makeTabs(44, "状態"),
        '=== "状態 45"',
        "",
        "    ```js",
        "    console.log(1);",
        "    ```",
        "",
      ].join("\n");
      env.write("docs/indented-code-and-tab-fence.md", md);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("リスト項目の中で 2 字下げした 45 タブを 45 として集計する", () => {
    const env = setup();
    try {
      const indentedTabs = Array.from(
        { length: 45 },
        (_, i) => `  === "リスト ${i + 1}"\n\n      中身 ${i + 1}\n`,
      ).join("\n");
      env.write("docs/list-tabs.md", `- item\n\n${indentedTabs}`);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("外側のタブの中で 4 字下げした引用ブロック内の 45 タブを 45 として集計する", () => {
    const env = setup();
    try {
      const quotedTabs = Array.from(
        { length: 45 },
        (_, i) => `    > === "内側 ${i + 1}"\n    >\n    >     中身 ${i + 1}\n    >`,
      ).join("\n");
      env.write("docs/tab-with-blockquote.md", `=== "外側"\n\n${quotedTabs}\n`);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has45: css.includes("nth-child(45)"),
          has46: css.includes("nth-child(46)"),
        },
        { has45: true, has46: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("引用記号が 16,000 個連なる 1 行を含んでもスタック上限を超えず、後続のタブを集計する", () => {
    const env = setup();
    try {
      const deepQuote = `${">".repeat(16_000)} 深い引用`;
      env.write("docs/deep-quote.md", `${deepQuote}\n\n${makeTabs(22, "後続")}`);
      buildSource(env.root);
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has22: css.includes("nth-child(22)"),
          has23: css.includes("nth-child(23)"),
        },
        { has22: true, has23: false },
      );
    } finally {
      env.cleanup();
    }
  });

  test("引用間に多数の連続空行があっても線形時間で処理し、引用内の 25 タブを集計する", () => {
    const env = setup();
    try {
      const part1 = Array.from(
        { length: 12 },
        (_, i) => `> === "前半 ${i + 1}"\n>\n>     中身\n>`,
      ).join("\n");
      const blanks = "\n".repeat(20_000);
      const part2 = Array.from(
        { length: 13 },
        (_, i) => `> === "後半 ${i + 1}"\n>\n>     中身\n>`,
      ).join("\n");
      env.write("docs/many-blank-lines-in-quote.md", `${part1}\n${blanks}${part2}\n`);
      const started = performance.now();
      buildSource(env.root);
      const elapsedMs = performance.now() - started;
      const css = env.read("stylesheets/tabbed-extra.css");
      assert.deepStrictEqual(
        {
          has25: css.includes("nth-child(25)"),
          has26: css.includes("nth-child(26)"),
          fast: elapsedMs < 500,
        },
        { has25: true, has26: false, fast: true },
      );
    } finally {
      env.cleanup();
    }
  });
});
