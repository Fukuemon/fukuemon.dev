import { defineConfig, devices } from "@playwright/test";
import { previewPort } from "@fukuemon/e2e/config";

const PORT = await previewPort();

/**
 * apps/playground の E2E の config。vp dev で配信して流す。
 * BASE_URL を渡したときは配信を立てない。渡した URL の dev server は、流す人が先に立てておく。
 */
export default defineConfig({
  testDir: "./tests/specs",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: {
    baseURL: process.env["BASE_URL"] ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  ...(!process.env["BASE_URL"] && {
    webServer: {
      // constraint: Node の実行環境を偽物に差し替えるため、モジュールを 1 つずつ配信する dev server を使う
      command: `pnpm exec vp dev --port ${PORT} --strictPort`,
      cwd: "..",
      url: `http://localhost:${PORT}/code/`,
      reuseExistingServer: false,
    },
  }),
});
