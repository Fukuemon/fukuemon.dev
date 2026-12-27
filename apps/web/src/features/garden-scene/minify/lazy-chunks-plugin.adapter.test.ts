import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BundleOutput } from "./lazy-chunks.logic";
import { lazyChunksPlugin } from "./lazy-chunks-plugin.adapter";

const context = {
  error: (message: string): never => {
    throw new Error(message);
  },
};
const entry: BundleOutput = {
  type: "chunk",
  fileName: "_astro/entry.js",
  isEntry: true,
  facadeModuleId: "/repo/src/garden-entry.adapter.ts",
  dynamicImports: ["_astro/koi.js"],
};
const koi: BundleOutput = { type: "chunk", fileName: "_astro/koi.js", code: "koi" };

let out = "";
beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), "lazy-chunks-"));
});
afterEach(() => rmSync(out, { recursive: true, force: true }));

const collected = (bundle: Record<string, BundleOutput>) => {
  const plugin = lazyChunksPlugin("garden-entry.adapter.ts");
  plugin.collect().generateBundle.handler.call(context, {}, bundle);
  return plugin;
};
const emit = (plugin: ReturnType<typeof lazyChunksPlugin>) =>
  plugin.emit().hooks["astro:build:done"]({ dir: pathToFileURL(`${out}/`) });

describe("lazyChunksPlugin", () => {
  it("集めたファイルを、配信の出力へ書く", () => {
    emit(collected({ [entry.fileName]: entry, [koi.fileName]: koi }));

    expect(readFileSync(join(out, "_astro/koi.js"), "utf8")).toBe("koi");
  });

  it("入口に分かれたファイルが無いと、ビルドが失敗する", () => {
    expect(() => collected({ [entry.fileName]: { ...entry, dynamicImports: [] } })).toThrow(
      "分かれたファイルが無い",
    );
  });

  it("庭の入口のバンドルが 1 つも無いと、ビルドが失敗する", () => {
    expect(() => emit(collected({}))).toThrow("集めていない");
  });

  it("同じ名前で中身の違うファイルがあると、ビルドが失敗する", () => {
    mkdirSync(join(out, "_astro"));
    writeFileSync(join(out, "_astro/koi.js"), "other");

    expect(() => emit(collected({ [entry.fileName]: entry, [koi.fileName]: koi }))).toThrow(
      "中身の違う",
    );
  });
});
