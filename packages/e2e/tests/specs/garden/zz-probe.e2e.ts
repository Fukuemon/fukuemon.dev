import { expect, test } from "@playwright/test";
import { htmlElement } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { probeFrames, probeReport } from "../../widgets/actions/probe-frames";
import { settledCenterX } from "../../widgets/waits/settled-center-x";

test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "dark" });

interface TraceEvent {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args: { name?: string };
}

/** 区間の中で長くかかった処理を、プロセス、スレッド、名前ごとに足した一覧。入れ子の処理は両方に数える */
const busiest = (events: TraceEvent[], from: number, to: number): string[] => {
  const names = new Map(
    events
      .filter((e) => e.ph === "M" && e.name.endsWith("_name"))
      .map((e) => [`${e.name}${e.pid}/${e.name === "thread_name" ? e.tid : ""}`, e.args.name]),
  );
  const sums = new Map<string, { ms: number; count: number; max: number }>();
  for (const e of events) {
    const ms = (Math.min(e.ts + (e.dur ?? 0), to) - Math.max(e.ts, from)) / 1000;
    if (e.ph !== "X" || ms <= 0) continue;
    const key = `${names.get(`process_name${e.pid}/`)}|${names.get(`thread_name${e.pid}/${e.tid}`)}|${e.name}`;
    const sum = sums.get(key) ?? { ms: 0, count: 0, max: 0 };
    sums.set(key, { ms: sum.ms + ms, count: sum.count + 1, max: Math.max(sum.max, ms) });
  }
  return [...sums]
    .sort(([, a], [, b]) => b.ms - a.ms)
    .slice(0, 45)
    .map(([key, s]) => `${key} sum=${Math.round(s.ms)} n=${s.count} max=${Math.round(s.max)}`);
};

for (const [season, time] of [
  ["autumn", "night"],
  ["summer", "day"],
] as const) {
  test(`probe ${season} ${time}`, async ({ page, browser }) => {
    await presetSettings(page, { season, time });
    await probeFrames(page);
    await browser.startTracing(page, {
      categories: [
        "blink.user_timing",
        "toplevel",
        "gpu",
        "viz",
        "cc",
        "devtools.timeline",
        "disabled-by-default-gpu.service",
        "__metadata",
      ],
    });
    await page.goto("/");
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    const polls: string[] = [];
    try {
      await expect
        .poll(async () => {
          const t = Date.now();
          const x = await settledCenterX(page.getByTestId("garden-card-profile"));
          polls.push(`${x === null ? "null" : x.toFixed(3)}@${Date.now() - t}ms`);
          return x !== null && Math.abs(x - 0.5) < 0.1;
        })
        .toBe(true);
    } finally {
      const report = await probeReport(page);
      console.log(`PROBE ${JSON.stringify({ ...report, time, polls })}`);
      const trace = JSON.parse((await browser.stopTracing()).toString()) as {
        traceEvents: TraceEvent[];
      };
      const at = (name: string) => trace.traceEvents.find((e) => e.name === name)?.ts ?? 0;
      const done = at("garden-intro-done");
      console.log(`TRACE ${season} ${time} events=${trace.traceEvents.length} done=${done}`);
      for (const line of busiest(trace.traceEvents, done, done + 10_000_000)) {
        console.log(`BUSY ${season} ${line}`);
      }
    }
  });
}
