import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { glob } from "astro/loaders";
import type { Loader } from "astro/loaders";
import { planSeries } from "@fukuemon/content-model";
import { excludedContentPatterns } from "../shared/sample-content";

/** 記事の原稿を置くディレクトリ。`apps/web` からの相対パス。 */
export const ARTICLES_DIR = "src/content/articles";

const INDEX = /^index\.mdx?$/;

/** index.md を持つ、`articles/` 直下のディレクトリの名前 */
function readSeriesIndexNames(articlesDir: string): Set<string> {
  const names = new Set<string>();
  if (!existsSync(articlesDir)) return names;
  for (const dir of readdirSync(articlesDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    if (readdirSync(join(articlesDir, dir.name)).some((f) => INDEX.test(f))) names.add(dir.name);
  }
  return names;
}

/** シリーズの `index.md` を読み込む。 */
export function seriesLoader(): Loader {
  return glob({
    base: `./${ARTICLES_DIR}`,
    pattern: ["*/index.{md,mdx}", ...excludedContentPatterns(process.env)],
  });
}

/**
 * 記事を読み込んだ後に、シリーズの構造と order をチェックする。
 * チェックをページの描画に任せると、そのページを使わない build で抜ける。
 * index.md は記事ではなくシリーズの定義なので、記事の collection から外す。
 */
export function articlesLoader(): Loader {
  const inner = glob({
    base: `./${ARTICLES_DIR}`,
    // playground/ の下は、記事に埋め込む実行環境の初期ファイルで、記事ではない
    pattern: [
      "**/*.{md,mdx}",
      "!*/index.{md,mdx}",
      "!**/playground/**",
      ...excludedContentPatterns(process.env),
    ],
  });
  return {
    name: "articles-with-series-check",
    async load(context) {
      await inner.load(context);
      const entries = [...context.store.values()].map((e) => {
        const order: unknown = e.data["order"];
        return {
          path: e.filePath?.slice(`${ARTICLES_DIR}/`.length) ?? e.id,
          order: typeof order === "number" ? order : undefined,
        };
      });
      const root = fileURLToPath(context.config.root);
      planSeries(entries, readSeriesIndexNames(join(root, ARTICLES_DIR)));
    },
  };
}
