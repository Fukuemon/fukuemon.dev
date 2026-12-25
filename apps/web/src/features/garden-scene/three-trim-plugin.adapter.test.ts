import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { ShaderChunk } from "three";
import { parseAst } from "vite-plus";
import { describe, expect, it } from "vitest";
import { threeTrimPlugin } from "./three-trim-plugin.adapter";
import { CHUNK_ROOTS, keptChunks } from "./three-trim.logic";

const THREE_FILE = join(
  dirname(createRequire(import.meta.url).resolve("three")),
  "three.module.js",
);
const SCENE_ID = "/repo/src/features/garden-scene/x.adapter.ts";

const context = {
  parse: (source: string) => parseAst(source),
  error: (message: string): never => {
    throw new Error(message);
  },
};

/** 庭のファイル 1 つと three を通して、ビルドの終わりまで進める */
function build(code: string, three = readFileSync(THREE_FILE, "utf8")): void {
  const plugin = threeTrimPlugin();
  plugin.transform.call(context, code, SCENE_ID);
  plugin.transform.call(context, three, THREE_FILE);
  plugin.buildEnd.call(context);
}

describe("threeTrimPlugin", () => {
  it("残す名前とそこからたどれる ShaderChunk のほかを、空にする", () => {
    const plugin = threeTrimPlugin();
    const output =
      plugin.transform.call(context, readFileSync(THREE_FILE, "utf8"), THREE_FILE)?.code ?? "";
    const kept = keptChunks(new Map(Object.entries(ShaderChunk)));
    const emptied = output.match(/= "";$/gm)?.length ?? 0;
    expect(emptied).toBe(Object.keys(ShaderChunk).length - kept.size);
    expect(CHUNK_ROOTS.every((name) => kept.has(name))).toBe(true);
    expect(output).toContain(JSON.stringify(ShaderChunk.colorspace_pars_fragment));
  });

  it("ShaderMaterial と MeshBasicMaterial だけの庭は、通る", () => {
    expect(() =>
      build('import { Material, MeshBasicMaterial, ShaderMaterial } from "three";'),
    ).not.toThrow();
  });

  it.each([
    ["材質を足した", 'import { MeshStandardMaterial } from "three";', "MeshStandardMaterial"],
    ["材質を省ける物体を足した", 'import { Points } from "three";', "Points"],
    ["three の全体を読んだ", 'import * as THREE from "three";', "*"],
    ["addons を読んだ", 'import { X } from "three/addons/x.js";', "*"],
    ["動的に読んだ", 'const three = () => import("three");', "*"],
    ["許す一覧に無い名前を読んだ", 'import { AxesHelper } from "three";', "AxesHelper"],
    ["名前を再エクスポートした", 'export { X } from "three";', "*"],
    ["全体を再エクスポートした", 'export * from "three";', "*"],
    [
      "空にした名前を読んだ",
      "const v = `#include <lights_physical_pars_fragment>\\nvoid main(){}`;",
      "lights_physical_pars_fragment",
    ],
    ["背景を指定した", "scene.background = color;", "scene.background"],
    [
      "空白 2 個で空にした名前を読んだ",
      "const v = `#include  <lights_physical_pars_fragment>\\nvoid main(){}`;",
      "lights_physical_pars_fragment",
    ],
  ])("庭が%sときは、ビルドが失敗する", (_name, code, reason) => {
    expect(() => build(code)).toThrow(reason);
  });

  it("残す名前が three に無いときは、ビルドが失敗する", () => {
    const three = 'var a = "x"; const ShaderChunk = { meshbasic_vert: a };';
    expect(() => build("", three)).toThrow("meshbasic_frag");
  });

  it("three がバンドルに無いときは、ビルドが失敗する", () => {
    const plugin = threeTrimPlugin();
    expect(() => plugin.buildEnd.call(context)).toThrow("three.module.js");
  });

  it("入口が違うバンドルは、何も変えない", () => {
    const plugin = threeTrimPlugin({ entry: "scroll-garden-entry.adapter.ts" });
    plugin.buildStart({ input: ["/repo/src/garden-entry.adapter.ts"] });
    expect(plugin.transform.call(context, "", THREE_FILE)).toBeNull();
    plugin.buildStart({ input: ["/repo/src/scroll-garden-entry.adapter.ts"] });
    expect(plugin.transform.call(context, "", SCENE_ID)).toBeNull();
  });
});
