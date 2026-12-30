import type { Page } from "@playwright/test";

import { openArticleFrame } from "./embedded";

/** 記事の教材の ID。プロジェクトの JSON はこのファイルが返す。 */
const PROJECT_ID = "intro/hello";

const NODE_PROJECT = {
  tool: "node",
  version: "1",
  files: { "index.js": "console.log(1);\n" },
  open: "index.js",
  start: [{ command: "node", args: ["index.js"], name: "server" }],
};

const SQL_PROJECT = {
  tool: "sql",
  version: "1",
  files: { "query.sql": "select 1;\n" },
  open: "query.sql",
};

/** DB を使う Node の教材を、記事の枠に入れずに開く。 */
export const openNodeDatabasePage = async (page: Page) => {
  await page.route(`**/playground-projects/${PROJECT_ID}.json`, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { ...NODE_PROJECT, database: true },
    }),
  );
  await page.goto(`/code/?project=${PROJECT_ID}&runtimes=node,sql`);
};

/**
 * 記事の教材を開いた枠を、記事のサイトの origin の親に入れて開く。
 * `received` は、親が枠から受けたメッセージを返す。
 */
export const openProjectFrame = async (
  page: Page,
  baseURL: string,
  tool: "node" | "node-db" | "sql",
) => {
  await page.context().route(`**/playground-projects/${PROJECT_ID}.json`, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        node: NODE_PROJECT,
        "node-db": { ...NODE_PROJECT, database: true },
        sql: SQL_PROJECT,
      }[tool],
    }),
  );
  await page.addInitScript(() => {
    const received: unknown[] = [];
    Object.assign(window, { __received: received });
    window.addEventListener("message", (event) => received.push(event.data));
  });
  const runtimes = { node: "node", "node-db": "node,sql", sql: "sql" }[tool];
  const { frame, send } = await openArticleFrame(
    page,
    `${baseURL}/code/?project=${PROJECT_ID}&runtimes=${runtimes}`,
  );
  return {
    frame,
    send,
    received: () => page.evaluate<{ type: string }[]>("window.__received"),
  };
};
