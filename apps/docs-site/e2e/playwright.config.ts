import { defineConfig, devices } from "@playwright/test";
import { previewPort } from "@fukuemon/e2e/config";

const PORT = await previewPort();

export default defineConfig({
  testDir: "./tests/specs",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "acceptance",
      testMatch: "acceptance/**/*.e2e.ts",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        // constraint: 組み立てた dist/ を wrangler で配信し、_headers のヘッダを本番と同じに返す。組み立ては数分掛かるので、ここでは組み立てず、流す人が先に build を実行する(context/testing/e2e.md)
        command: `pnpm exec wrangler dev --local --port ${PORT}`,
        cwd: "..",
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
      },
});
