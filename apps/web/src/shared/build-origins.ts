import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { applyOrigins, type Origins, PROD_PLAYGROUND_ORIGIN } from "./origins";

/** Vite のプラグインのうち、サイト共通 CSS の置き換えが使う部分 */
interface CssPlugin {
  readonly name: string;
  readonly enforce: "pre";
  transform(code: string, id: string): string | undefined;
}

/** サイト共通 CSS の外部リンク判定に書いた本番の origin を、このビルドの origin に置き換える */
export function siteOriginCss(origins: Origins): CssPlugin {
  return {
    name: "site-origin-css",
    enforce: "pre",
    transform(code, id) {
      const [path = ""] = id.split("?");
      if (!path.endsWith("/styles/site.css")) return undefined;
      return applyOrigins(code, origins);
    },
  };
}

/** ビルドの最後に、出力の `_headers` の CORS の許可元を、このビルドの origin に置き換える */
export function headersOrigins(origins: Origins): AstroIntegration {
  return {
    name: "headers-origins",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const headersPath = join(fileURLToPath(dir), "_headers");
        if (!existsSync(headersPath)) throw new Error(`${headersPath} が無い`);
        const current = readFileSync(headersPath, "utf8");
        const next = applyOrigins(current, origins);
        if (origins.playground !== PROD_PLAYGROUND_ORIGIN && next === current) {
          throw new Error(`${PROD_PLAYGROUND_ORIGIN} が _headers に無い`);
        }
        writeFileSync(headersPath, next);
      },
    },
  };
}
