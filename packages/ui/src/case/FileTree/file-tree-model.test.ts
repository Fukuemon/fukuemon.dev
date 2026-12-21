import { describe, expect, it } from "vitest";

import type { TreeNode } from "../../base/TreeView/TreeView";
import {
  ancestorIds,
  directoriesOf,
  find,
  isWithin,
  moveProblemOf,
  problemOf,
} from "./file-tree-model";

const items: TreeNode[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "src/app", label: "app", children: [{ id: "src/app/main.ts", label: "main.ts" }] },
      { id: "src/index.ts", label: "index.ts" },
    ],
  },
  { id: "lib", label: "lib", children: [{ id: "lib/index.ts", label: "index.ts" }] },
  { id: "node_modules", label: "node_modules", children: [] },
  { id: "README.md", label: "README.md" },
];

describe("find", () => {
  it("根の項目では、親を undefined にして返す", () => {
    expect(find(items, "README.md")).toEqual({ node: items[3], parent: undefined });
  });

  it("深い項目では、直接の親を付けて返す", () => {
    const found = find(items, "src/app/main.ts");
    expect(found?.node.label).toBe("main.ts");
    expect(found?.parent?.id).toBe("src/app");
  });

  it("木に無い id では undefined を返す", () => {
    expect(find(items, "missing")).toBeUndefined();
  });
});

describe("problemOf", () => {
  it("空の名前を断る", () => {
    expect(problemOf("", [])).toBe("名前を入れてください。");
  });

  it("/ を含む名前を断る", () => {
    expect(problemOf("a/b", [])).toBe("名前に / は使えません。");
  });

  it.each([".", ".."])("%s を断る", (name) => {
    expect(problemOf(name, [])).toBe(". と .. は名前に使えません。");
  });

  it("同じ場所に同じ名前があるときは、その名前を入れた理由を返す", () => {
    expect(problemOf("a.ts", ["b.ts", "a.ts"])).toBe("a.ts は、この場所に既にあります。");
  });

  it("誤りが無いときは undefined を返す", () => {
    expect(problemOf("c.ts", ["a.ts", "b.ts"])).toBeUndefined();
  });

  it("名前の大文字小文字は区別する", () => {
    expect(problemOf("A.ts", ["a.ts"])).toBeUndefined();
  });
});

describe("isWithin", () => {
  it("同じ id と、その下の id で true を返す", () => {
    expect(isWithin("src", "src")).toBe(true);
    expect(isWithin("src/app", "src")).toBe(true);
  });

  it("名前の前半が同じだけの別のディレクトリでは false を返す", () => {
    expect(isWithin("src2", "src")).toBe(false);
    expect(isWithin("src", "src/app")).toBe(false);
  });
});

describe("ancestorIds", () => {
  it("根では空の配列を返す", () => {
    expect(ancestorIds(undefined)).toEqual([]);
  });

  it("ディレクトリ自身と祖先を、根から順に返す", () => {
    expect(ancestorIds("src/app/lib")).toEqual(["src", "src/app", "src/app/lib"]);
  });
});

describe("directoriesOf", () => {
  it("ファイルを除き、ディレクトリだけを入れ子のまま返す", () => {
    expect(directoriesOf(items, () => true)).toEqual([
      { id: "src", label: "src", children: [{ id: "src/app", label: "app", children: [] }] },
      { id: "lib", label: "lib", children: [] },
      { id: "node_modules", label: "node_modules", children: [] },
    ]);
  });

  it("canMoveInto が false のディレクトリとその下を除く", () => {
    const result = directoriesOf(items, (id) => id !== "src/app" && id !== "node_modules");
    expect(result).toEqual([
      { id: "src", label: "src", children: [] },
      { id: "lib", label: "lib", children: [] },
    ]);
  });
});

describe("moveProblemOf", () => {
  it("いまの親へ移すときは null を返す", () => {
    expect(moveProblemOf(items, "src/index.ts", "src")).toBeNull();
    expect(moveProblemOf(items, "README.md", undefined)).toBeNull();
  });

  it("移す項目が木に無いときは null を返す", () => {
    expect(moveProblemOf(items, "missing", "lib")).toBeNull();
  });

  it("ディレクトリを自分の行へ落としたときは null を返す", () => {
    expect(moveProblemOf(items, "src", "src")).toBeNull();
  });

  it("移す先が木に無いか、ファイルのときは null を返す", () => {
    expect(moveProblemOf(items, "README.md", "missing")).toBeNull();
    expect(moveProblemOf(items, "README.md", "lib/index.ts")).toBeNull();
  });

  it("ディレクトリを自分の中へ移すときは理由を返す", () => {
    expect(moveProblemOf(items, "src", "src/app")).toBe("ディレクトリを、自分の中へは移せません。");
  });

  it("移す先に同じ名前の項目があるときは、移した後のパスを入れた理由を返す", () => {
    expect(moveProblemOf(items, "src/index.ts", "lib")).toBe(
      "lib/index.ts は既にあります。別の名前にしてください。",
    );
  });

  it("根に同じ名前の項目があるときは、名前だけを入れた理由を返す", () => {
    const withDuplicate: TreeNode[] = [
      ...items,
      { id: "docs", label: "docs", children: [{ id: "docs/README.md", label: "README.md" }] },
    ];
    expect(moveProblemOf(withDuplicate, "docs/README.md", undefined)).toBe(
      "README.md は既にあります。別の名前にしてください。",
    );
  });

  it("誤りが無いときは undefined を返す", () => {
    expect(moveProblemOf(items, "README.md", "lib")).toBeUndefined();
    expect(moveProblemOf(items, "src/app/main.ts", undefined)).toBeUndefined();
  });
});
