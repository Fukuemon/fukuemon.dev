import { isEmbedId, playgroundProjectSchema } from "@fukuemon/playground-project";
import { describe, expect, it } from "vitest";

import { workspaceKey } from "../workspace/workspace";
import { nodeDefaultProject, sqlDefaultProject } from "./defaults";
import {
  findSample,
  nodeHttpSample,
  reactViteProject,
  reactViteSample,
  sqlAggregateSample,
  storageScopeOf,
} from "./samples";

describe("サンプル", () => {
  it("React（Vite）のプロジェクトは、プロジェクトの schema に合う", () => {
    expect(playgroundProjectSchema.safeParse(reactViteProject).success).toBe(true);
  });

  it("Node の HTTP サーバーと SQL の集計は、サンプルを足す前の既定のプロジェクトを開く", () => {
    expect([nodeHttpSample.project, sqlAggregateSample.project]).toStrictEqual([
      nodeDefaultProject,
      sqlDefaultProject,
    ]);
  });

  it("React（Vite）の保存のキーの後ろの部分は、埋め込みの ID の形に合わない", () => {
    expect(isEmbedId(reactViteSample.storageScope ?? "")).toBe(false);
  });
});

describe("findSample", () => {
  it.each([
    ["react-vite", reactViteSample],
    ["node-http", nodeHttpSample],
    ["sql-aggregate", sqlAggregateSample],
    ["unknown", undefined],
  ])("%s では、そのサンプルを返す", (id, expected) => {
    expect(findSample(id)).toBe(expected);
  });
});

describe("storageScopeOf と workspaceKey", () => {
  const keyOf = (tool: "node" | "sql", search: string) => {
    const target = storageScopeOf(search);
    return target && workspaceKey(tool, target.scope);
  };

  it.each([
    ["node", "?runtimes=node", "node:default"],
    ["sql", "?runtimes=sql", "sql:default"],
    ["node", "?runtimes=node&sample=node-http", "node:default"],
    ["sql", "?runtimes=sql&sample=sql-aggregate", "sql:default"],
    ["node", "?runtimes=node&sample=react-vite", "node:sample:react-vite"],
    ["node", "?sample=react-vite&project=intro/todo-app", "node:intro/todo-app"],
  ] as const)("%s のツールを %s で開くと、%s に保存する", (tool, search, expected) => {
    expect(keyOf(tool, search)).toBe(expected);
  });

  it.each([["?sample=unknown"], ["?project=a/b?x=1"]])(
    "%s では、プロジェクトを開けないので、保存のキーを決めない",
    (search) => {
      expect(storageScopeOf(search)).toBeUndefined();
    },
  );
});
