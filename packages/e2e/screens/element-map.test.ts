import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  findInconsistencies,
  flattenNesting,
  insertUnbuiltElements,
  mergeElementLists,
  type ScreenElement,
  type UnbuiltElement,
} from "./element-map.ts";

const shown = (name: string): ScreenElement => ({ name, kind: "表示" });
const names = (elements: readonly ScreenElement[]) => elements.map((element) => element.name);
const unbuilt = (name: string, after?: string): UnbuiltElement => ({
  screenId: "s",
  name,
  kind: "操作",
  reason: "unimplemented",
  note: "未実装",
  ...(after === undefined ? {} : { after }),
});

describe("mergeElementLists", () => {
  it("後の並びにだけある要素を、直前の要素のすぐ後ろに置く", () => {
    const merged = mergeElementLists([
      [shown("a"), shown("c")],
      [shown("a"), shown("b"), shown("c"), shown("d")],
    ]);
    assert.deepEqual(names(merged), ["a", "b", "c", "d"]);
  });

  it("直前の要素が無い要素は先頭に置く", () => {
    assert.deepEqual(names(mergeElementLists([[shown("b")], [shown("a"), shown("b")]])), [
      "a",
      "b",
    ]);
  });
});

describe("flattenNesting", () => {
  const nested = (name: string, ancestors: string[]) => ({
    name,
    kind: "表示" as const,
    ancestors,
  });

  it("3 段の入れ子は、一番外の祖先を親にする", () => {
    assert.deepEqual(flattenNesting([nested("c", ["a", "b"])], [], []), [
      { name: "c", kind: "表示", parent: "a" },
    ]);
  });

  it("親を持たせない要素には親を付けず、その子はその要素を親にする", () => {
    assert.deepEqual(flattenNesting([nested("x", ["a"]), nested("y", ["a", "x"])], ["x"], []), [
      { name: "x", kind: "表示" },
      { name: "y", kind: "表示", parent: "x" },
    ]);
  });

  it("親にしない要素を飛ばし、外側の祖先を親にする", () => {
    assert.deepEqual(flattenNesting([nested("c", ["a", "b"])], [], ["a"]), [
      { name: "c", kind: "表示", parent: "b" },
    ]);
    assert.deepEqual(flattenNesting([nested("c", ["a"])], [], ["a"]), [
      { name: "c", kind: "表示" },
    ]);
  });
});

describe("insertUnbuiltElements", () => {
  it("一覧の順に after の後ろに差し込み、after を省くと先頭に置く", () => {
    const { elements, missingAfter } = insertUnbuiltElements(
      [shown("a"), shown("d")],
      [unbuilt("b", "a"), unbuilt("c", "b"), unbuilt("z")],
    );
    assert.deepEqual(names(elements), ["z", "a", "b", "c", "d"]);
    assert.deepEqual(missingAfter, []);
    assert.deepEqual(elements[0], { name: "z", kind: "操作" });
  });

  it("after の要素が無ければ、名前を返して差し込まない", () => {
    const { elements, missingAfter } = insertUnbuiltElements([shown("a")], [unbuilt("b", "x")]);
    assert.deepEqual(names(elements), ["a"]);
    assert.deepEqual(missingAfter, ["x"]);
  });
});

describe("findInconsistencies", () => {
  it("種別、要素 ID、親の違いを集める", () => {
    const found = findInconsistencies([
      { name: "a", kind: "表示", testid: "t", parent: "p" },
      { name: "a", kind: "操作" },
    ]);
    assert.deepEqual(found, [
      { name: "a", field: "種別", values: ["表示", "操作"] },
      { name: "a", field: "要素 ID", values: ["t", "なし"] },
      { name: "a", field: "親", values: ["p", "なし"] },
    ]);
  });

  it("同じ内容なら空を返す", () => {
    assert.deepEqual(findInconsistencies([shown("a"), shown("a")]), []);
  });
});
