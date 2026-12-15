import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// constraint: E2E と同じく、ビルドした apps/web/dist/ を astro preview で配信して撮る。dev server の画面は本番の HTML と違う
export default defineConfig({
  ...base,
  testDir: "./screens",
  testMatch: "**/*.capture.ts",
  fullyParallel: false,
  workers: 1,
  expect: { timeout: 45_000 },
  projects: [{ name: "screens", use: { ...devices["Desktop Chrome"] } }],
});
