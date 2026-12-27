import { defineConfig, devices } from "@playwright/test";
import { previewPort } from "@fukuemon/e2e/config";

const PORT = await previewPort();
// constraint: 手元の HTTPS の origin は自己署名の証明書なので、SPKI で許可する。headless shell ではプレビューが表示されないので、channel を替える
const CHANNEL = process.env["SCREENS_BROWSER_CHANNEL"];
const CERT_SPKI = process.env["SCREENS_CERT_SPKI"];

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
  projects: [
    {
      name: "screens",
      use: {
        ...devices["Desktop Chrome"],
        ...(CHANNEL ? { channel: CHANNEL } : {}),
        ...(CERT_SPKI
          ? { launchOptions: { args: [`--ignore-certificate-errors-spki-list=${CERT_SPKI}`] } }
          : {}),
      },
    },
  ],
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
