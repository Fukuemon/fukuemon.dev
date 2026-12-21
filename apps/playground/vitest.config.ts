import { runtimeScripts } from "@fukuemon/runtime-bridge/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // テストが import する @fukuemon/runtime-bridge は、DB の中継のスクリプトを束ねて読む
  plugins: [runtimeScripts()],
  test: {
    include: ["test/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
      reporter: ["text-summary"],
    },
  },
});
