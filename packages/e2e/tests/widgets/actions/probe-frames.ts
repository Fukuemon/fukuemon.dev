import type { Page } from "@playwright/test";

interface Probe {
  __frames: string[];
}

/** フレームごとに、開いてからの時刻（ms）とプロフィールの文の左上の位置（px）を記録する。開く前に呼ぶ */
export const probeFrames = (page: Page) =>
  page.addInitScript(() => {
    const frames: string[] = [];
    (window as unknown as Probe).__frames = frames;
    const tick = (now: number) => {
      const r = document.querySelector("[data-garden-card]")?.getBoundingClientRect();
      frames.push(`${Math.round(now)}:${r?.x.toFixed(1)}:${r?.y.toFixed(1)}`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** `probeFrames` の記録のうち色を差し始めた後の最大 120 フレームと、季節と、イントロの時刻を返す */
export const probeReport = (page: Page) =>
  page.evaluate(() => {
    const [enter, done] = ["garden-enter", "garden-intro-done"].map((n) =>
      Math.round(performance.getEntriesByName(n)[0]?.startTime ?? 0),
    );
    const frames = (window as unknown as Probe).__frames.filter((f) => parseInt(f) >= enter!);
    const { season } = document.documentElement.dataset;
    return { season, enter, done, count: frames.length, frames: frames.slice(0, 120).join(" ") };
  });
