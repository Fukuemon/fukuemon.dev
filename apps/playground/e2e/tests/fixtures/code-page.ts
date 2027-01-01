import { fileURLToPath } from "node:url";
import type { Frame, Page } from "@playwright/test";

type FakeRuntimeLog = { starts: string[]; shellInput: string[] };

const FAKE_BACKEND = fileURLToPath(new URL("fake-runtime-backend.js", import.meta.url));

/** Node の実行環境を偽物に差し替える。unkernel のイメージを配信元から読まずに、Node の画面を開ける。 */
export const fakeRuntimeBackend = (page: Page) =>
  page.route("**/session/launch/runtime-backend.adapter.ts*", (route) =>
    route.fulfill({ path: FAKE_BACKEND, contentType: "text/javascript" }),
  );

/** 偽の実行環境のコマンドが出す出力を差し替える。画面を開く前に呼ぶ。 */
export const fakeCommandOutput = (page: Page, output: string) =>
  page.addInitScript((text) => {
    Object.assign(window, { __fakeCommandOutput: text });
  }, output);

/** 偽の実行環境の `npm` が返す終了コードを差し替える。画面を開く前に呼ぶ。 */
export const fakeInstallExitCode = (page: Page, exitCode: number) =>
  page.addInitScript((code) => {
    Object.assign(window, { __fakeInstallExitCode: code });
  }, exitCode);

/** 偽の実行環境が起動したコマンドと、シェルに渡った入力を読む。 */
export const readFakeRuntime = (page: Page | Frame) =>
  page.evaluate<FakeRuntimeLog>("window.__fakeRuntime");

/** 偽の実行環境の、最後に起動した起動のコマンドを、終了コード code で終わらせる。 */
export const exitFakeCommand = (page: Page | Frame, code: number) =>
  page.evaluate(`window.__fakeRuntime.exitCommand(${code})`);

/** 偽の実行環境のコンソールに、level の記録を 1 件足す。 */
export const emitFakeConsole = (page: Page | Frame, level: "log" | "error", text: string) =>
  page.evaluate(
    `window.__fakeRuntime.emitConsole(${JSON.stringify(level)}, ${JSON.stringify(text)})`,
  );

/** 偽の実行環境の HTTP の記録に、url を開発サーバーへ送った 1 件を足す。 */
export const emitFakeHttp = (page: Page | Frame, url: string) =>
  page.evaluate(`window.__fakeRuntime.emitHttp(${JSON.stringify(url)})`);

/** 偽の実行環境のコマンドを、サーバーを待ち受けたものにする。画面を開く前に呼ぶ。 */
export const fakeListeningCommands = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { __fakeListens: true });
  });

/** 偽の実行環境の挙動を決めるフラグを、画面を開く前に立てる。 */
export const fakeRuntimeFlags = async (
  page: Page,
  flags: Partial<
    Record<
      | "__fakeBootHangs"
      | "__fakeBootFails"
      | "__fakeInstallHangs"
      | "__fakeStartFails"
      | "__fakeKeepsPorts",
      boolean
    >
  >,
) => {
  await page.addInitScript((values) => {
    Object.assign(window, values);
  }, flags);
};

/** 偽の中継のページを返す。画面の読み込みは、テストが showScreen を呼ぶまで知らせない。 */
export const fakeRelayPage = (page: Page) =>
  page.route("**/fake-relay.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
      body: `<!doctype html><title>中継</title><script>addEventListener("message", (event) => {
        if (event.data?.type !== "preview:open") return;
        const load = () => event.source.postMessage({ type: "preview:loaded" }, event.origin);
        load.relayWindow = window;
        parent.__fakeRelays.push(load);
      });</script>`,
    }),
  );

/** text を読み上げの領域に足した回数を、ページを開いた時から数える。回数は countAnnounced で読む。 */
export const countAnnouncements = (page: Page, text: string) =>
  page.addInitScript((wanted) => {
    let count = 0;
    Object.assign(window, { __announced: () => count });
    new MutationObserver((records) => {
      for (const record of records) {
        const target =
          record.target instanceof Element ? record.target : record.target.parentElement;
        const inStatus = target?.closest("output, [role=status]");
        for (const node of record.addedNodes) {
          const element = node instanceof Element ? node : undefined;
          const statuses = element?.matches("output, [role=status]")
            ? [element]
            : [...(element?.querySelectorAll("output, [role=status]") ?? [])];
          const added = inStatus ? [node] : statuses;
          count += added.filter((item) => item.textContent?.includes(wanted)).length;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, text);
export const countAnnounced = (page: Page) => page.evaluate<number>("window.__announced()");

/** 偽の実行環境を、code で操作する。例: `listen(3000)`。 */
export const driveFakeRuntime = (page: Page | Frame, code: string) =>
  page.evaluate(`window.__fakeRuntime.${code}`);
