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
  it("訪問者に渡すファイルのパスと中身が、教材を本物のファイルにする前と同じ", () => {
    const hashes = Object.entries(honoProject.files).map(([path, content]) => [
      path,
      sha256(content),
    ]);
    expect(Object.fromEntries(hashes)).toStrictEqual({
      "package.json": "77742929f8062bdfd335e854322f21478a1ee021ab8630f63b85b322049fc70b",
      "package-lock.json": "5d166f27c567fe964b84f3b378837c5f3dd17a22618f7f7a90fd4466bea551a0",
      "src/index.js": "cbad56875c6cbc2b5dba11826d81ab63e6a5eead6df72e30463176969941d83e",
      "src/routes/books.js": "a20ec8808b5360320b59082d832b407a2a5faa4eb967778fd6cb08d04e53ad4b",
      "src/data.js": "7f284eb66ca7b76a3f34b4aa2845b6fb4bbe9b8fd8139fff82bf42f071ac6771",
    });
  });

  it("保存のキーと version と起動の設定が、教材を本物のファイルにする前と同じ", () => {
    const { tool, version, open, start } = honoProject;
    expect([honoSample.id, honoSample.storageScope]).toStrictEqual(["hono", "sample:hono"]);
    expect({ tool, version, open, start }).toStrictEqual({
      tool: "node",
      version: "sample-1",
      open: "src/routes/books.js",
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
