import type { Page } from "@playwright/test";
import { settledCenterX } from "../waits/settled-center-x";
import { probeReport } from "./probe-frames";

/** プロフィールの文が止まるまで最大 45 秒待ち、確認 1 回ごとの所要時間とフレームの記録を 1 行で返す。`probeFrames` を呼んで開いたページで使う */
export const probeSettle = async (page: Page): Promise<string> => {
  const start = Date.now();
  const polls: string[] = [];
  let x: number | null = null;
  while (x === null && Date.now() - start < 45_000) {
    const t = Date.now();
    x = await settledCenterX(page.getByTestId("garden-card-profile"));
    polls.push(`${x?.toFixed(3) ?? "null"}@${Date.now() - t}ms`);
  }
  return JSON.stringify({ total: Date.now() - start, polls, ...(await probeReport(page)) });
};
