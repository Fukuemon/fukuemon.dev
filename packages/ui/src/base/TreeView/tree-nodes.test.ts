import { describe, expect, it } from "vitest";

import type { TreeEditor, TreeNode } from "./TreeView";
import { ancestorsOf, branchesToOpen, findTypeAheadMatch, flatten } from "./tree-nodes";

const items: TreeNode[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "src/app", label: "app", children: [{ id: "src/app/main.ts", label: "main.ts" }] },
      { id: "src/index.ts", label: "index.ts" },
    ],
  },
  { id: "readme", label: "README.md" },
];

describe("flatten", () => {
  it("閉じた枝の子を含めず、根の項目だけを返す", () => {
    expect(flatten(items, new Set()).map((v) => v.node.id)).toEqual(["src", "readme"]);
  });

  it("開いた枝の子を、見える順に平らに並べる", () => {
    const visible = flatten(items, new Set(["src", "src/app"]));
    expect(visible.map((v) => v.node.id)).toEqual([
      "src",
      "src/app",
      "src/app/main.ts",
      "src/index.ts",
      "readme",
    ]);
  });

  it("深さ、親の id、兄弟の数、兄弟の中の位置を付ける", () => {
    const visible = flatten(items, new Set(["src"]));
    expect(visible.map(({ node, ...rest }) => [node.id, rest])).toEqual([
      ["src", { level: 1, parentId: undefined, setSize: 2, posInSet: 1 }],
      ["src/app", { level: 2, parentId: "src", setSize: 2, posInSet: 1 }],
      ["src/index.ts", { level: 2, parentId: "src", setSize: 2, posInSet: 2 }],
      ["readme", { level: 1, parentId: undefined, setSize: 2, posInSet: 2 }],
    ]);
  });

  it("開いていても、子を持たない項目の下は並べない", () => {
    expect(flatten(items, new Set(["readme"])).map((v) => v.node.id)).toEqual(["src", "readme"]);
  });

  it("空の木では空の配列を返す", () => {
    expect(flatten([], new Set())).toEqual([]);
  });
});

describe("ancestorsOf", () => {
  it("根の項目では空の配列を返す", () => {
    expect(ancestorsOf(items, "readme")).toEqual([]);
  });

  it("祖先の枝の id を、根から順に返す", () => {
    expect(ancestorsOf(items, "src/app/main.ts")).toEqual(["src", "src/app"]);
  });

  it("木に無い id では undefined を返す", () => {
    expect(ancestorsOf(items, "missing")).toBeUndefined();
  });
});

describe("branchesToOpen", () => {
  it("欄が無いときは何も開かない", () => {
    expect(branchesToOpen(items, undefined)).toEqual([]);
  });

  it("rename は、その項目の祖先だけを開く", () => {
    const editor: TreeEditor = { kind: "rename", id: "src/app/main.ts", content: null };
    expect(branchesToOpen(items, editor)).toEqual(["src", "src/app"]);
  });

  it("insert は、親とその祖先を開く", () => {
    const editor: TreeEditor = {
      kind: "insert",
      parentId: "src/app",
      isBranch: false,
      content: null,
    };
    expect(branchesToOpen(items, editor)).toEqual(["src", "src/app"]);
  });

  it("根へ足す insert では何も開かない", () => {
    const editor: TreeEditor = {
      kind: "insert",
      parentId: undefined,
      isBranch: false,
      content: null,
    };
    expect(branchesToOpen(items, editor)).toEqual([]);
  });

  it("木に無い項目の rename では何も開かない", () => {
    const editor: TreeEditor = { kind: "rename", id: "missing", content: null };
    expect(branchesToOpen(items, editor)).toEqual([]);
  });
});

describe("findTypeAheadMatch", () => {
  const visible = flatten(
    [
      { id: "a1", label: "Alpha" },
      { id: "b1", label: "Beta" },
      { id: "a2", label: "Apple" },
      { id: "b2", label: "Berry" },
    ],
    new Set(),
  );

  it("打った文字で始まる最初の項目を、大文字小文字を区別せずに返す", () => {
    expect(findTypeAheadMatch(visible, "be", 0)).toBe("b1");
  });

  it("index の項目から探し始め、末尾の後は先頭へ戻る", () => {
    expect(findTypeAheadMatch(visible, "al", 3)).toBe("a1");
  });

  it("同じ文字の繰り返しでは、index の次の項目から巡る", () => {
    expect(findTypeAheadMatch(visible, "a", 0)).toBe("a2");
    expect(findTypeAheadMatch(visible, "aa", 0)).toBe("a2");
    expect(findTypeAheadMatch(visible, "a", 2)).toBe("a1");
  });

  it("文字の並びが違うときは、並び全体で探す", () => {
    expect(findTypeAheadMatch(visible, "ap", 0)).toBe("a2");
  });

  it("どの項目にも当たらないときは undefined を返す", () => {
    expect(findTypeAheadMatch(visible, "z", 0)).toBeUndefined();
  });
});
