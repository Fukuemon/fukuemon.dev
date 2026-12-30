import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// 撮るバージョンの名前。改修前のアプリを撮るときは VARIANT=改修前 を渡す。字幕と、エビデンスのファイルの名前に使う
const VARIANT = process.env["VARIANT"] ?? "改修後";

/**
 * エビデンスを撮るときの config。E2E の config に、録画と字幕と操作ごとの止めを足す。
 * 撮るアプリの URL は E2E の config の baseURL が決める。改修前と比べるときは、改修前のアプリの URL を渡して、もう 1 回撮る。
 */
export default defineConfig(base, {
  // Playwright がテストごとに書く元の録画と、その一覧の JSON。エビデンスは、スキルの scripts/collect.mjs が JSON を読んで evidence/<テストの名前>/ にまとめる
  outputDir: `evidence/.playwright/${VARIANT}`,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: `evidence/report/${VARIANT}` }],
    ["json", { outputFile: `evidence/.playwright/${VARIANT}.json` }],
  ],
  // E2E の config の metadata は丸ごと置き換わるので、重ねて残す
  metadata: { ...base.metadata, capture: true, variant: VARIANT },
  // project の use が config の use より優先され、devices の 1280x720 が効くので、project にも viewport を足す
  ...(base.projects && {
    projects: base.projects.map((project) => ({
      ...project,
      use: { ...project.use, viewport: { width: 1600, height: 900 } },
    })),
  }),
  use: {
    video: {
      mode: "on",
      size: { width: 1600, height: 900 },
      // 字幕は fixtures/caption.ts のバナーで出す。操作の名前(Click getByTestId(...))は人が読む文ではないので消し、押す要素を囲む
      show: {
        actions: {
          duration: 1500,
          style: {
            title: "display: none",
            point:
              "width: 24px; height: 24px; border-radius: 50%; background: rgba(255, 152, 0, .6)",
            highlight: "outline: 3px solid #ff9800",
          },
        },
      },
    },
  },
});
