import { defineConfig } from "vitest/config";

import { runtimeScripts } from "./vite";

export default defineConfig({
  plugins: [runtimeScripts()],
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts", "vite.ts"],
      // 中継のスクリプトの入り口は、実行環境の中の Node の標準入出力をつなぐだけで、server.ts のテストが中身を踏む
      exclude: ["src/relay/main.ts", "src/test/**", "src/**/*.test.ts", "src/**/*.d.ts"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
      reporter: ["text-summary"],
    },
  },
});
