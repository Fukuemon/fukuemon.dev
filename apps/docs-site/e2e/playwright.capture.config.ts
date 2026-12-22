import { defineConfig } from "@playwright/test";
import { captureConfig } from "@fukuemon/e2e/config";
import base from "./playwright.config";

export default defineConfig(captureConfig(base, "tests/evidence"), {
  // constraint: 撮影では操作ごとに 1.5 秒止まり、7 画面を 1 本で開く S2 が既定の 30 秒を超えるので、撮るときだけ延ばす
  timeout: 300_000,
  // constraint: project の use は config の use より優先され、devices の 1280x720 が録画の左上に小さく描かれるので、project に録画と同じ大きさを渡す(context/testing/evidence.md)
  ...(base.projects && {
    projects: base.projects.map((project) => ({
      ...project,
      use: { ...project.use, viewport: { width: 1600, height: 900 } },
    })),
  }),
});
