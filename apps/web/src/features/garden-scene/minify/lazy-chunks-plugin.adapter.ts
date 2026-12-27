import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { lazyChunksOf, type BundleOutput } from "./lazy-chunks.logic";

type CollectPlugin = Readonly<{
  name: string;
  apply: "build";
  generateBundle: Readonly<{
    order: "post";
    handler: (
      this: { error: (message: string) => never },
      options: unknown,
      bundle: Readonly<Record<string, BundleOutput>>,
    ) => void;
  }>;
}>;

type EmitIntegration = Readonly<{
  name: string;
  hooks: Readonly<{ "astro:build:done": (params: { dir: URL }) => void }>;
}>;

/**
 * worker の入口から分かれたファイルを、配信の出力へ書き出す。
 * worker のビルドで `collect` が中身を集め、ビルドの終わりに `emit` が書く。
 * 分かれたファイルが無いときと、書き出す先に同じ名前で中身の違うファイルがあるときは、ビルドを失敗させる。
 * @param entry 入口のモジュールのファイル名
 * @returns `collect` は `vite.worker.plugins` に、`emit` は Astro の `integrations` に渡す
 * @example
 * ```ts
 * const lazy = lazyChunksPlugin("garden-entry.adapter.ts");
 * defineConfig({ integrations: [lazy.emit()], vite: { worker: { plugins: () => [lazy.collect()] } } });
 * ```
 */
export function lazyChunksPlugin(
  entry: string,
): Readonly<{ collect: () => CollectPlugin; emit: () => EmitIntegration }> {
  // constraint: Astro 7.4.11 は、`?worker&url` で読む worker の分かれたファイルを prerender の出力に書いたまま配信の出力へ移さず、消すので、本番で 404 になる(2026-12-27 にビルドした dist で確認)。Astro が移すようになったら、このプラグインを消す
  const found = new Map<string, string>();
  return {
    collect: () => ({
      name: "garden-lazy-chunks-collect",
      apply: "build",
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          const chunks = lazyChunksOf(bundle, entry);
          if (chunks === null) return;
          if (chunks.length === 0) this.error(`${entry} から分かれたファイルが無い`);
          for (const { fileName, code } of chunks) found.set(fileName, code);
        },
      },
    }),
    emit: () => ({
      name: "garden-lazy-chunks-emit",
      hooks: {
        "astro:build:done": ({ dir }) => {
          if (found.size === 0) throw new Error(`${entry} から分かれたファイルを集めていない`);
          for (const [fileName, code] of found) {
            const target = fileURLToPath(new URL(fileName, dir));
            if (existsSync(target)) {
              if (readFileSync(target, "utf8") !== code) {
                throw new Error(`${target} に、中身の違う同じ名前のファイルがある`);
              }
              continue;
            }
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, code);
          }
        },
      },
    }),
  };
}
