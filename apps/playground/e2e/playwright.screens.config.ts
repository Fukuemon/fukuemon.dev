import { defineConfig, devices } from "@playwright/test";
import { previewPort } from "@fukuemon/e2e/config";

const PORT = await previewPort();

// constraint: 画面仕様の撮影は、vp build したディレクトリを vp preview で配信して撮る。dev server は /code/ に COOP と COEP を返すが、本番のバンドルと違う
// constraint: BASE_URL を渡したときは配信を立てない。渡した URL のサイトは、流す人が先に立てておく
export default defineConfig({
  testDir: "./screens",
  testMatch: "**/*.capture.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  expect: { timeout: 60_000 },
  use: { baseURL: process.env["BASE_URL"] ?? `http://localhost:${PORT}` },
  projects: [{ name: "screens", use: { ...devices["Desktop Chrome"] } }],
  ...(process.env["BASE_URL"]
    ? {}
    : {
        webServer: {
          command: `pnpm exec vp preview --port ${PORT} --strictPort`,
          cwd: "..",
          url: `http://localhost:${PORT}/code/`,
          reuseExistingServer: false,
        },
      }),
});
