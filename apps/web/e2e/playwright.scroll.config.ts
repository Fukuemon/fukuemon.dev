import { defineConfig } from "@playwright/test";
import { previewPort } from "@fukuemon/e2e/config";
import base from "./playwright.config";

const PORT = await previewPort();

// 新しい庭の spec の config。環境変数 PUBLIC_GARDEN_SCROLL を付けてビルドした apps/web/.dist-scroll/ を配信する
export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  projects: (base.projects ?? [])
    .filter(({ name }) => name === "garden")
    .map((project) => ({
      ...project,
      testMatch: "garden/garden-scroll.e2e.ts",
      testIgnore: [],
    })),
  webServer: {
    command: `pnpm exec astro preview --outDir .dist-scroll --port ${PORT} --strictPort --ignore-lock`,
    cwd: "..",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
