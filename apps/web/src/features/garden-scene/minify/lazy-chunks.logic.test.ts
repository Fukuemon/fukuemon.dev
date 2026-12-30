import { describe, expect, it } from "vitest";
import { lazyChunksOf, type BundleOutput } from "./lazy-chunks.logic";

const entry: BundleOutput = {
  type: "chunk",
  fileName: "_astro/entry.js",
  code: "entry",
  isEntry: true,
  facadeModuleId: "/repo/src/garden-entry.adapter.ts",
  dynamicImports: ["_astro/koi.js"],
};
const koi: BundleOutput = {
  type: "chunk",
  fileName: "_astro/koi.js",
  code: "koi",
  imports: ["_astro/entry.js", "_astro/shared.js"],
};
const shared: BundleOutput = { type: "chunk", fileName: "_astro/shared.js", code: "shared" };
const bundle = { [entry.fileName]: entry, [koi.fileName]: koi, [shared.fileName]: shared };

describe("lazyChunksOf", () => {
  it("分かれたファイルと、そのファイルが読むファイルを返し、入口は含めない", () => {
    expect(lazyChunksOf(bundle, "garden-entry.adapter.ts")).toStrictEqual([
      { fileName: "_astro/koi.js", code: "koi" },
      { fileName: "_astro/shared.js", code: "shared" },
    ]);
  });

  it("入口が違うバンドルは、null を返す", () => {
    expect(lazyChunksOf(bundle, "ink-gate-entry.adapter.ts")).toBeNull();
  });
});
