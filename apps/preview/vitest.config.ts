import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // *.main.ts は、グローバルを引数にして関数を呼ぶだけの起動の 1 か所である
      exclude: ["src/**/*.test.ts", "src/client/*.main.ts"],
      thresholds: { branches: 90, functions: 90, lines: 90, statements: 90 },
      reporter: ["text-summary"],
    },
  },
});
