import type { PlaygroundProject } from "@fukuemon/playground-project";
import { describe, expect, it } from "vitest";

import { panesFor, parseRuntimes, usesNode } from "./runtimes";

const sorted = (search: string) => {
  const { selected, first } = parseRuntimes(search);
  return { selected: [...selected].sort(), first };
};

describe("parseRuntimes", () => {
  it.each([
    ["runtimes が無い", "", ["go", "node", "shell", "sql"], undefined],
    ["有効な値が無い", "?runtimes=ruby,", ["go", "node", "shell", "sql"], undefined],
    ["1 つの値", "?runtimes=sql", ["sql"], "sql"],
    ["知らない値を含む", "?runtimes=ruby,sql,node", ["node", "sql"], "sql"],
    ["空白を含む", "?runtimes=node,%20sql", ["node", "sql"], "node"],
    ["shell だけ", "?runtimes=shell", ["node", "shell", "sql"], "shell"],
  ])("%s ときは、選んだものと先頭の値を返す", (_, search, selected, first) => {
    expect(sorted(search)).toStrictEqual({ selected, first });
  });
});

describe("usesNode", () => {
  it.each([
    ["?runtimes=node", true],
    ["?runtimes=go", true],
    ["?runtimes=sql", false],
    ["", true],
  ])("%s では %s", (search, expected) => {
    expect(usesNode(parseRuntimes(search))).toBe(expected);
  });
});

describe("panesFor", () => {
  const common = { version: "v", files: { "a.txt": "" }, open: "a.txt" };
  const node: PlaygroundProject = { tool: "node", ...common, start: [] };
  const nodeDb: PlaygroundProject = { ...node, database: true };
  const sql: PlaygroundProject = { tool: "sql", ...common };
  const go: PlaygroundProject = { tool: "go", ...common };

  it.each([
    ["node のプロジェクトを runtimes=node で", node, "?runtimes=node", { node: true, sql: false }],
    [
      "DB の node のプロジェクトを runtimes=node で",
      nodeDb,
      "?runtimes=node",
      { node: true, sql: false },
    ],
    [
      "DB の node のプロジェクトを runtimes=node,sql で",
      nodeDb,
      "?runtimes=node,sql",
      { node: true, sql: true },
    ],
    [
      "DB の node のプロジェクトを runtimes=sql で",
      nodeDb,
      "?runtimes=sql",
      { node: false, sql: true },
    ],
    [
      "DB の無い node のプロジェクトを runtimes=sql で",
      node,
      "?runtimes=sql",
      { node: false, sql: false },
    ],
    ["DB の node のプロジェクトを runtimes 無しで", nodeDb, "", { node: true, sql: true }],
    ["sql のプロジェクトを runtimes=sql で", sql, "?runtimes=sql", { node: false, sql: true }],
    ["sql のプロジェクトを runtimes=node で", sql, "?runtimes=node", { node: false, sql: false }],
    ["go のプロジェクトを runtimes=go で", go, "?runtimes=go", { node: false, sql: false }],
  ])("%s開くと、%s", (_, project, search, expected) => {
    expect(panesFor(parseRuntimes(search), project)).toStrictEqual(expected);
  });
});
