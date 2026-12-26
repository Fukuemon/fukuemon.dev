import { build } from "rolldown";
import type { Plugin } from "vite";

const QUERY = "?bundle";

/**
 * `<path>?bundle` の import を、path を 1 つの ES module に束ねた文字列にする。
 * つなぎは、実行環境の中の Node が動かす DB の中継のスクリプトを、この文字列で実行環境に書く。束ねた結果は、コミットしない (packages/runtime-bridge/DesignDoc.md)。
 *
 * @returns `?bundle` クエリを解決する Vite プラグイン
 * @example
 * export default defineConfig({
 *   plugins: [runtimeScripts()],
 * });
 */
export function runtimeScripts(): Plugin {
  return {
    name: "runtime-bridge-scripts",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!source.endsWith(QUERY)) return null;
      const resolved = await this.resolve(source.slice(0, -QUERY.length), importer, {
        skipSelf: true,
      });
      return resolved ? `${resolved.id}${QUERY}` : null;
    },
    async load(id) {
      if (!id.endsWith(QUERY)) return null;
      const input = id.slice(0, -QUERY.length);
      const result = await build({
        input,
        platform: "node",
        write: false,
        output: { format: "esm" },
        logLevel: "warn",
      });
      const [chunk] = result.output;
      if (!chunk || chunk.type !== "chunk") throw new Error(`${input} を束ねられない`);
      for (const module of chunk.moduleIds) this.addWatchFile(module);
      return `export default ${JSON.stringify(chunk.code)};`;
    },
  };
}
