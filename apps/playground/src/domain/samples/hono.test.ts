import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import { honoProject } from "./hono";
import { honoSample } from "./samples";

const sampleDir = join(import.meta.dirname, "../../../../../materials/samples/hono");

const sha256 = (content: string) => createHash("sha256").update(content).digest("hex");

const isHidden = (path: string) => {
  const directories = path.split("/");
  const name = directories.pop() ?? "";
  return (
    directories.includes("node_modules") ||
    name === "playground.json" ||
    name === "source.json" ||
    /\.test\./.test(name)
  );
};

describe("Hono のサンプル", () => {
  it("訪問者に渡すファイルのパスと中身が、期待の値と一致する", () => {
    const hashes = Object.entries(honoProject.files).map(([path, content]) => [
      path,
      sha256(content),
    ]);
    expect(Object.fromEntries(hashes)).toStrictEqual({
      "package.json": "da6cec18b08bb9ea65850daa4c5d483014a89e0d85a1e9e2805f195090fb672c",
      "package-lock.json": "5d166f27c567fe964b84f3b378837c5f3dd17a22618f7f7a90fd4466bea551a0",
      "src/index.ts": "73dfcb78d42552125cfb4d8e3f99f35dd529c9cc5f4a4156d520fc1a0bb8a397",
      "src/routes/books.ts": "ef988f95db3bd0b5d0f2a46acc2f8dfeb6d7bc0162e57940756e9214f2f49649",
      "src/data.ts": "6a8d3b5e2d0b6b6d20bda8e3f5b14effad76aa8c89e755ee7890ec03fe1fbc1d",
    });
  });

  it("保存のキーと version と起動の設定が、期待の値と一致する", () => {
    const { tool, version, open, start } = honoProject;
    expect([honoSample.id, honoSample.storageScope]).toStrictEqual(["hono", "sample:hono"]);
    expect({ tool, version, open, start }).toStrictEqual({
      tool: "node",
      version: "sample-1",
      open: "src/routes/books.ts",
      start: [{ command: "npm", args: ["run", "dev"], name: "サーバー" }],
    });
  });

  it("playground.json、source.json、テストと、node_modules のほかは、置いたファイルを全て渡す", () => {
    const onDisk = readdirSync(sampleDir, { withFileTypes: true, recursive: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(sampleDir, join(entry.parentPath, entry.name)).split(sep).join("/"))
      .filter((path) => !isHidden(path));
    expect(Object.keys(honoProject.files).sort()).toStrictEqual(onDisk.sort());
  });
});
