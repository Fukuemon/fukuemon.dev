import { runtimeScripts } from "@fukuemon/runtime-bridge/vite";
import viteReact from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Vitest が project ごとに設定を書き換えるので、project ごとに新しく作る
const browser = (contextOptions?: { hasTouch: boolean }) => ({
  enabled: true,
  provider: playwright(contextOptions ? { contextOptions } : {}),
  headless: true,
  instances: [{ browser: "chromium" as const }],
});

export default defineConfig({
  // テストが import する @fukuemon/runtime-bridge は、DB の中継のスクリプトを束ねて読む
  plugins: [viteReact(), runtimeScripts()],
  // テストの途中で最適化すると Vite がテストを読み直し、CI の初回の実行が失敗する
  optimizeDeps: {
    include: ["react-dom/client", "react-dom/server", "@xterm/xterm", "@xterm/addon-fit"],
    exclude: ["@electric-sql/pglite"],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["test/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
          exclude: ["src/**/*.browser.test.tsx", "src/**/*.coarse.test.tsx"],
        },
      },
      {
        // 知らせの重なりと横はみ出しは、実際の描画の矩形を測らないと確認できない
        extends: true,
        test: { name: "layout", include: ["src/**/*.browser.test.tsx"], browser: browser() },
      },
      {
        extends: true,
        test: {
          name: "layout-coarse",
          include: ["src/**/*.coarse.test.tsx"],
          browser: browser({ hasTouch: true }),
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
      reporter: ["text-summary"],
    },
  },
});
