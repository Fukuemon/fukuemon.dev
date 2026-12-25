#!/usr/bin/env node
/**
 * 新しい庭（?garden=scroll）を幅 375px・高さ 812px で上から下まで一定の速さでスクロールし、コマの間隔の 95% の値と最大を測る。
 * 環境変数 PUBLIC_GARDEN_SCROLL=true でビルドした apps/web/.dist-scroll/ を配るので、build:scroll の後に、リポジトリの直下で実行する。
 *
 *   node scripts/measure-top-scroll.mjs [--runs 3] [--cpu 1] [--duration 4000] [--season spring] [--time day] [--path /?garden=scroll] [--dist apps/web/.dist-scroll] [--out scroll-results]
 *
 * 既定は実際の GPU（macOS の Metal）、CPU の制限なし（--cpu 1）、幅 375px、高さ 812px、3 回である。
 * 計測用の requestAnimationFrame が、最初にスクロール位置が動いたコマから最後の位置を描いたコマまで進んだ間隔（ms）を測る。
 * 待機中の間引きが効く区間ではなく、スクロールでカメラが追従している区間の間隔であり、前後の canvas の幅と高さも記録する。
 * コマの間隔の 95% の値が 33ms 以内、最大が 50ms 以内なら合格（passed: true）とする。
 *
 * 終了コードは、全ての回を測れたら 0、途中の回が失敗したら 1、引数と前提が不正なら 2 である。
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { cpus } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";

const EXIT_USAGE_CODE = 2;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const VIEWPORT_WIDTH = 375;
const VIEWPORT_HEIGHT = 812;
const DEVICE_SCALE_FACTOR = 2;
const WARMUP_FRAMES = 6;
const P95_RATIO = 0.95;
const P95_LIMIT_MS = 33;
const MAX_LIMIT_MS = 50;
const HALF_DIVISOR = 2;
const ROUND_SCALE = 100;
const SCROLL_END_TOLERANCE_PX = 2;
const READY_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 100;
const PLAIN_AFTER_MS = 1000;
const TOP_GAPS_COUNT = 5;
const JSON_INDENT = 2;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".png": "image/png",
};
const GZIP_EXTS = new Set([".html", ".js", ".css", ".svg", ".json"]);

/** 1 行の理由を出し、終了コード 2 で終わる */
function fail(message) {
  console.error(message);
  process.exit(EXIT_USAGE_CODE);
}

/** 配列の昇順での分位値（ms）を返す */
function percentile(values, ratio) {
  const sorted = [...values].toSorted((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index] ?? 0;
}

/** 配列の中央値を返す */
function median(values) {
  const sorted = [...values].toSorted((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % HALF_DIVISOR
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / HALF_DIVISOR;
}

/** 小数点以下 2 桁に丸める */
function roundMs(value) {
  return Math.round(value * ROUND_SCALE) / ROUND_SCALE;
}

/** 実行環境の機種名と CPU 名を返す */
function readMachineInfo() {
  const cpuModel = cpus()[0]?.model ?? "unknown";
  let model = process.platform;
  if (process.platform === "darwin") {
    try {
      model = execFileSync("sysctl", ["-n", "hw.model"], { encoding: "utf8" }).trim();
    } catch {
      model = "darwin";
    }
  }
  return { model, cpu: cpuModel, arch: process.arch };
}

/** 静的ファイルを gzip 圧縮して返すローカル配信サーバーを起動する */
async function startStaticServer(distDir) {
  const cache = new Map();
  const server = createServer((req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
      const file = resolve(distDir, `.${path.endsWith("/") ? `${path}index.html` : path}`);
      if (!file.startsWith(distDir + sep) || !statSync(file).isFile()) throw new Error("not found");
      const ext = extname(file);
      const headers = {
        "content-type": MIME_TYPES[ext] ?? "application/octet-stream",
        "cache-control": "no-store",
      };
      let body = cache.get(file);
      if (!body) {
        body = readFileSync(file);
        if (GZIP_EXTS.has(ext)) body = gzipSync(body);
        cache.set(file, body);
      }
      if (GZIP_EXTS.has(ext)) headers["content-encoding"] = "gzip";
      res.writeHead(HTTP_OK, headers).end(body);
    } catch {
      res.writeHead(HTTP_NOT_FOUND).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return { server, origin: `http://127.0.0.1:${port}` };
}

/** 1 回の試行を実行し、GPU 情報とスクロール中のコマの間隔を返す */
async function measureOnce(origin, options) {
  const browser = await chromium.launch({
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      deviceScaleFactor: DEVICE_SCALE_FACTOR,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    if (options.cpu > 1) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
    }
    await page.addInitScript(
      ({ season, time }) => {
        localStorage.setItem("fd-top-seen", "1");
        localStorage.setItem("fd-garden", "on");
        localStorage.setItem("fd-motion", "on");
        if (season !== "auto") localStorage.setItem("fd-season", season);
        if (time !== "auto") localStorage.setItem("fd-time", time);
      },
      { season: options.season, time: options.time },
    );
    await page.goto(`${origin}${options.path}`, { waitUntil: "load" });
    const outcome = await page.waitForFunction(
      (plainAfterMs) => {
        const classes = document.documentElement.classList;
        if (classes.contains("garden-ready") && classes.contains("scroll-garden")) return "ready";
        return performance.now() > plainAfterMs && !classes.contains("stage-on") ? "plain" : false;
      },
      PLAIN_AFTER_MS,
      { timeout: READY_TIMEOUT_MS, polling: POLL_INTERVAL_MS },
    );
    if ((await outcome.jsonValue()) === "plain") {
      throw new Error("庭がふつうのページに戻った");
    }

    const result = await page.evaluate(
      async ({ durationMs, warmupFrames }) => {
        await document.fonts.ready;
        for (let i = 0; i < warmupFrames; i++) {
          await new Promise((ok) => requestAnimationFrame(ok));
        }
        const readCanvasSize = () => {
          const canvas = document.querySelector("[data-garden-stage] canvas");
          return canvas instanceof HTMLCanvasElement
            ? { width: canvas.width, height: canvas.height }
            : null;
        };
        const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (maxY <= 0) {
          const currentCanvas = readCanvasSize();
          return {
            gaps: [],
            maxY,
            finalScrollY: window.scrollY,
            stillActive: false,
            canvasBefore: currentCanvas,
            canvasAfter: currentCanvas,
          };
        }
        window.scrollTo({ top: 0, behavior: "instant" });
        await new Promise((ok) => requestAnimationFrame(ok));
        const canvasBefore = readCanvasSize();
        const gaps = [];
        await new Promise((done) => {
          let start = 0;
          let prev = 0;
          let moved = false;
          let finishing = false;
          const step = (now) => {
            if (finishing) {
              gaps.push(now - prev);
              done();
              return;
            }
            if (!start) {
              start = now;
              prev = now;
              requestAnimationFrame(step);
              return;
            }
            const ratio = Math.min(1, (now - start) / durationMs);
            const nextY = maxY * ratio;
            if (!moved) {
              const beforeY = window.scrollY;
              window.scrollTo({ top: nextY, behavior: "instant" });
              if (window.scrollY !== beforeY) {
                moved = true;
                prev = now;
                if (ratio >= 1) finishing = true;
              } else if (ratio >= 1) {
                done();
                return;
              }
              requestAnimationFrame(step);
              return;
            }
            gaps.push(now - prev);
            prev = now;
            window.scrollTo({ top: nextY, behavior: "instant" });
            if (ratio >= 1) finishing = true;
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        const canvasAfter = readCanvasSize();
        const classes = document.documentElement.classList;
        return {
          gaps,
          maxY,
          finalScrollY: window.scrollY,
          stillActive: classes.contains("stage-on") && classes.contains("garden-ready"),
          canvasBefore,
          canvasAfter,
        };
      },
      { durationMs: options.durationMs, warmupFrames: WARMUP_FRAMES },
    );

    const gpu = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      if (!gl) return { vendor: "unknown", renderer: "unknown" };
      const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL))
        : String(gl.getParameter(gl.VENDOR));
      const renderer = debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return { vendor, renderer };
    });

    if (errors.length > 0) throw new Error(`ページで例外が起きた: ${errors.join("; ")}`);
    if (result.maxY <= 0) throw new Error("スクロールできる距離が 0 だった");
    if (!result.stillActive) throw new Error("スクロールの途中で庭が止まった");
    if (!result.canvasBefore || !result.canvasAfter) {
      throw new Error("canvas の大きさを取得できなかった");
    }
    if (result.finalScrollY < result.maxY - SCROLL_END_TOLERANCE_PX) {
      throw new Error(
        `ページの末尾までスクロールできなかった: ${result.finalScrollY}/${result.maxY}`,
      );
    }
    if (result.gaps.length === 0) throw new Error("コマの間隔を記録できなかった");

    const p50Ms = roundMs(median(result.gaps));
    const p95Ms = roundMs(percentile(result.gaps, P95_RATIO));
    const maxMs = roundMs(Math.max(...result.gaps));
    const topGaps = result.gaps
      .map((gap, index) => ({ frame: index, ms: roundMs(gap) }))
      .toSorted((a, b) => b.ms - a.ms)
      .slice(0, TOP_GAPS_COUNT);
    const canvas = {
      before: result.canvasBefore,
      after: result.canvasAfter,
      downgraded:
        result.canvasAfter.width < result.canvasBefore.width ||
        result.canvasAfter.height < result.canvasBefore.height,
    };
    return {
      gpu,
      frames: result.gaps.length,
      p50Ms,
      p95Ms,
      maxMs,
      topGaps,
      canvas,
      passed: p95Ms <= P95_LIMIT_MS && maxMs <= MAX_LIMIT_MS,
    };
  } finally {
    await browser.close();
  }
}

/** 引数を検証し、指定回数のスクロール計測を実行して結果を JSON に書き出す */
async function main() {
  const { values: opt } = parseArgs({
    options: {
      runs: { type: "string", default: "3" },
      cpu: { type: "string", default: "1" },
      duration: { type: "string", default: "4000" },
      season: { type: "string", default: "spring" },
      time: { type: "string", default: "day" },
      path: { type: "string", default: "/?garden=scroll" },
      dist: { type: "string", default: "apps/web/.dist-scroll" },
      out: { type: "string", default: "scroll-results" },
    },
  });

  const runs = Number(opt.runs);
  const cpu = Number(opt.cpu);
  const durationMs = Number(opt.duration);
  const distDir = resolve(opt.dist);
  if (
    ![runs, cpu, durationMs].every((n) => Number.isFinite(n) && n > 0) ||
    !Number.isInteger(runs) ||
    cpu < 1
  ) {
    fail("--runs は 1 以上の整数、--cpu は 1 以上、--duration は正の数にする");
  }
  if (!existsSync(join(distDir, "index.html"))) {
    fail(
      `${distDir}/index.html が無い。pnpm --filter @fukuemon/web run build:scroll の後に実行する`,
    );
  }
  if (!existsSync(chromium.executablePath())) {
    fail("Playwright の Chromium が無い。pnpm exec playwright install chromium で入れる");
  }
  mkdirSync(opt.out, { recursive: true });

  const machine = readMachineInfo();
  const { server, origin } = await startStaticServer(distDir);
  const rows = [];
  let gpu = { vendor: "unknown", renderer: "unknown" };
  try {
    for (let i = 0; i < runs; i++) {
      const measured = await measureOnce(origin, {
        cpu,
        durationMs,
        season: opt.season,
        time: opt.time,
        path: opt.path,
      });
      gpu = measured.gpu;
      const row = {
        run: i + 1,
        frames: measured.frames,
        p50Ms: measured.p50Ms,
        p95Ms: measured.p95Ms,
        maxMs: measured.maxMs,
        topGaps: measured.topGaps,
        canvas: measured.canvas,
        passed: measured.passed,
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    server.close();
  }

  const summary = {
    machine,
    gpu,
    conditions: {
      runs,
      cpu,
      durationMs,
      viewport: {
        width: VIEWPORT_WIDTH,
        height: VIEWPORT_HEIGHT,
        deviceScaleFactor: DEVICE_SCALE_FACTOR,
      },
      season: opt.season,
      time: opt.time,
      path: opt.path,
      limitsMs: { p95: P95_LIMIT_MS, max: MAX_LIMIT_MS },
    },
    median: {
      p50Ms: roundMs(median(rows.map((r) => r.p50Ms))),
      p95Ms: roundMs(median(rows.map((r) => r.p95Ms))),
      maxMs: roundMs(median(rows.map((r) => r.maxMs))),
    },
    worst: {
      p95Ms: roundMs(Math.max(...rows.map((r) => r.p95Ms))),
      maxMs: roundMs(Math.max(...rows.map((r) => r.maxMs))),
    },
    passed: rows.every((r) => r.passed),
    rows,
  };
  const file = join(
    opt.out,
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${opt.season}-${opt.time}-cpu${cpu}.json`,
  );
  writeFileSync(file, JSON.stringify(summary, null, JSON_INDENT));
  console.log(
    JSON.stringify({
      file,
      passed: summary.passed,
      median: summary.median,
      worst: summary.worst,
      gpu,
      machine,
    }),
  );
}

await main();
