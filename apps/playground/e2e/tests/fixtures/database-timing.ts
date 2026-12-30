import { type Page, test } from "@playwright/test";

const LOG_PREFIX = "[db-timing]";

/**
 * DB の Web Worker の作成と、`seeding`（DB の作成の完了）と `ready`（初期データの SQL の完了）の知らせの時刻を、
 * テストの名前を付けて標準出力に出す。段階が届くたびに出すので、準備の途中で失敗したテストにも、届いた段階までが残る。
 * 画面を開く前に呼ぶ。
 *
 * @param page - DB の画面を開くページ
 * @returns 記録の準備が終わると解決する
 * @example
 * await recordDatabaseTiming(page);
 * await page.goto("/code/?runtimes=sql");
 */
export const recordDatabaseTiming = async (page: Page) => {
  const { title } = test.info();
  page.on("console", (message) => {
    const text = message.text();
    if (text.startsWith(LOG_PREFIX)) process.stdout.write(`${text} test="${title}"\n`);
  });
  await page.addInitScript((prefix) => {
    window.Worker = new Proxy(window.Worker, {
      construct(target, args: ConstructorParameters<typeof Worker>) {
        const worker = new target(...args);
        if (!String(args[0]).includes("/sql-runtime/")) return worker;
        const createdAt = performance.now();
        console.debug(
          `${prefix} stage=worker-created at=${new Date().toISOString()} sincePageStartMs=${Math.round(createdAt)}`,
        );
        worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
          if (typeof data !== "object" || data === null || !("type" in data)) return;
          if (data.type !== "seeding" && data.type !== "ready") return;
          console.debug(
            `${prefix} stage=${data.type} sinceWorkerCreatedMs=${Math.round(performance.now() - createdAt)}`,
          );
        });
        return worker;
      },
    });
  }, LOG_PREFIX);
};
