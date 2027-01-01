import { Agent, request } from "node:http";
import { buffer } from "node:stream/consumers";
import type { Frame, Page } from "@playwright/test";

import { fakeRuntimeBackend } from "../../../../playground/e2e/tests/fixtures/code-page";

const SITE = "https://fukuemon.dev";
const PLAYGROUND = "https://play.fukuemon.dev";
const HTTP_REDIRECT = 300;
const HTTP_BAD_GATEWAY = 502;

/** `apps/playground` の dev server の port。`playwright.config.ts` が決めて環境変数に残す */
const playgroundBase = () => `http://localhost:${process.env["PLAYGROUND_PORT"]}`;

/** 本番の `public/_headers` のうち、記事と枠の接続に要るもの */
const siteHeaders = (path: string): Record<string, string> => {
  if (path.startsWith("/playground-projects/")) {
    return { "Access-Control-Allow-Origin": PLAYGROUND };
  }
  if (path.startsWith("/articles/")) {
    return {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    };
  }
  return {};
};

type Fetched = { status: number; headers: Record<string, string>; body: Buffer };

// constraint: route.fetch は接続を使い回し、dev server が閉じた接続に当たると EPIPE か ECONNRESET になる。同時の接続が多いと dev server の待ち行列があふれるので、本数も絞る
const devServerAgent = new Agent({ keepAlive: false, maxSockets: 8 });

const getOnce = (url: string, headers: Record<string, string>): Promise<Fetched> =>
  new Promise((resolve, reject) => {
    request(url, { agent: devServerAgent, headers }, (response) => {
      const received: Record<string, string> = {};
      for (const [name, value] of Object.entries(response.headers)) received[name] = String(value);
      buffer(response).then(
        (body) =>
          resolve({
            status: response.statusCode ?? HTTP_BAD_GATEWAY,
            headers: received,
            body,
          }),
        reject,
      );
    })
      .on("error", reject)
      .end();
  });

/**
 * 本番の 2 つの origin を、手元の記事の配信と `apps/playground` の dev server につなぐ。
 * 記事と枠は、本番と同じ origin でメッセージを送り合う。Node の実行環境は偽物にする。
 *
 * @param page - 記事を開く前のページ
 * @param baseURL - ビルドした記事を配る URL
 * @param rewriteArticle - 記事の HTML を書き換える関数。本文に無い組み合わせの教材を作るときに使う
 */
export async function connectRealPlayground(
  page: Page,
  baseURL: string,
  rewriteArticle: (html: string) => string = (html) => html,
): Promise<void> {
  await page.context().route(`${SITE}/**`, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` });
    const headers = { ...response.headers(), ...siteHeaders(url.pathname) };
    const isArticle = url.pathname.startsWith("/articles/") && response.status() < HTTP_REDIRECT;
    await route.fulfill(
      isArticle
        ? { response, headers, body: rewriteArticle(await response.text()) }
        : { response, headers },
    );
  });
  await page.context().route(`${PLAYGROUND}/**`, async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill(
      await getOnce(`${playgroundBase()}${url.pathname}${url.search}`, route.request().headers()),
    );
  });
  // constraint: dev server の HMR の接続は本番の origin に向くので、外へ出さずに受けたままにする
  await page.routeWebSocket(/play\.fukuemon\.dev/, () => undefined);
  await fakeRuntimeBackend(page);
}

/** 枠の中身の Frame。偽の実行環境を枠の中で操作するときに使う。 */
export function playgroundFrame(page: Page): Frame {
  const frame = page.frames().find((candidate) => candidate.url().startsWith(PLAYGROUND));
  if (!frame) throw new Error("プレイグラウンドの枠が無い");
  return frame;
}

/** `playground-node` の記事の 1 つ目の教材を、SQL だけの教材に差し替える */
export const firstEmbedAsSql = (html: string) =>
  html.replace(
    /data-playground-tool="node" data-playground-src="[^"]*node-server"/,
    `data-playground-tool="sql" data-playground-src="${PLAYGROUND}/code/?runtimes=sql&#x26;project=article-elements-playground-sql/sql-orders"`,
  );
