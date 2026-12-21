import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PROD_SITE_ORIGIN, applySiteOrigin } from "./src/shared/lib/origin";

/** Vite のプラグインのうち、出力の置き換えが使う部分 */
interface DeployOriginsPlugin {
  readonly name: string;
  readonly apply: "build";
  configResolved(config: { root: string; build: { outDir: string } }): void;
  closeBundle(): void;
}

/** 置き換える出力のファイル。`public/` の同名のファイルが、本番の値で書いてある */
const FILES = ["_headers", "_redirects"] as const;

/** ビルドの最後に、出力の `_headers` の frame-ancestors と `_redirects` の遷移先を、このビルドの origin に置き換える */
export function deployOrigins(siteOrigin: string): DeployOriginsPlugin {
  let outDir = "";
  return {
    name: "deploy-origins",
    apply: "build",
    configResolved: (config) => {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle: () => {
      for (const file of FILES) {
        const path = join(outDir, file);
        if (!existsSync(path)) throw new Error(`${path} が無い`);
        const current = readFileSync(path, "utf8");
        const next = applySiteOrigin(current, siteOrigin);
        if (siteOrigin !== PROD_SITE_ORIGIN && next === current) {
          throw new Error(`${PROD_SITE_ORIGIN} が ${file} に無い`);
        }
        writeFileSync(path, next);
      }
    },
  };
}
