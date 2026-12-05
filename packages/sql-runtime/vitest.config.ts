import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // constraint: GitHub Actions のランナーでは、ファイルで最初に PGlite を作るテストと beforeAll が 7 秒近くかかるため、上限をその約 3 倍にする(出典: https://github.com/Fukuemon/fukuemon.dev/issues/317)
    testTimeout: 20_000,
    hookTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: [
        "src/index.ts",
        "src/lossless-json.ts",
        "src/schema.ts",
        "src/worker/database.ts",
        "src/worker/handler.ts",
      ],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
      reporter: ["text-summary"],
    },
  },
});
