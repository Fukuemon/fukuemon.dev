import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { themeScript } from "@fukuemon/ui/color-theme";
import { runtimeScripts } from "@fukuemon/runtime-bridge/vite";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { type Connect, type Plugin, defineConfig } from "vite";
import { deployOrigins } from "./deploy-origins";
import { resolveSiteOrigin } from "./src/shared/lib/origin";

// ツールは、index.html を持つディレクトリから読む
const tools = readdirSync(import.meta.dirname, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(import.meta.dirname, d.name, "index.html")))
  .map((d) => d.name);

// constraint: public/_headers の /assets/pglite-worker-* と同じ名前にする。cross-origin isolation のページは、COEP を返さない Worker のスクリプトを読めない
const PGLITE_WORKER = "pglite-worker";
const isPgliteWorker = (url: string) =>
  url.startsWith(`/assets/${PGLITE_WORKER}-`) ||
  (url.includes("worker_file") && url.includes("/sql-runtime/src/worker/"));

// public/_headers は Cloudflare でだけ働く。手元の vp dev と vp preview でも、/code/ と DB の Worker のスクリプトに同じヘッダを返す
const isolate = (server: { middlewares: Connect.Server }) => {
  server.middlewares.use((request, response, next) => {
    if (request.url?.startsWith("/code/")) {
      response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
      response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    } else if (request.url && isPgliteWorker(request.url)) {
      response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    }
    next();
  });
};
const isolationHeaders: Plugin = {
  name: "code-isolation-headers",
  configureServer: isolate,
  configurePreviewServer: isolate,
};

// constraint: URL の theme は最初の描画の前に当てる。head-prepend にすると、meta charset が先頭の 1024 バイトより後ろへ押し出される
const colorThemeScript: Plugin = {
  name: "color-theme-script",
  transformIndexHtml: () => [{ tag: "script", children: themeScript(), injectTo: "head" }],
};

// constraint: src/shared/lib/site-origin.ts の SITE_ORIGIN と同じ条件で環境変数を採る。dev のビルドだけ替える
const siteOrigin = resolveSiteOrigin(
  process.env["VITE_SITE_ORIGIN"],
  process.env["VITE_DEPLOY_TARGET"] === "dev",
);

export default defineConfig({
  /** React Compiler は apps/playground にだけ入れる。外すときは babel の plugin を消す (apps/playground/adr/react-compiler.md)。 */
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    isolationHeaders,
    colorThemeScript,
    runtimeScripts(),
    deployOrigins(siteOrigin),
  ],
  // PGlite は .wasm と .data を import.meta.url から相対で読むので、事前のバンドルから外す
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  worker: {
    format: "es",
    rollupOptions: {
      output: {
        // constraint: WebKit は、Worker が import するスクリプトにも COEP を求める。/assets/ では COEP を pglite-worker-* にだけ返すので、Worker のスクリプトを import の無い 1 つのファイルにする
        codeSplitting: false,
        entryFileNames: (chunk) =>
          chunk.facadeModuleId?.includes("/sql-runtime/src/worker/")
            ? `assets/${PGLITE_WORKER}-[hash].js`
            : "assets/[name]-[hash].js",
      },
    },
  },
  build: {
    // フォントを CSS に埋めると、使わない文字の範囲まで描画を止める CSS と一緒に配る。apps/web と同じ扱いにする
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    rollupOptions: {
      input: Object.fromEntries(
        tools.map((tool) => [tool, join(import.meta.dirname, tool, "index.html")]),
      ),
      output: {
        // エディタはコードの実行環境とスライドのページが使う。1 つのチャンクにして、ページの間でキャッシュを共有する
        advancedChunks: {
          groups: [
            {
              name: "code-editor",
              test: /node_modules[\\/](@codemirror|@lezer|@replit|crelt|style-mod|w3c-keyname)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
