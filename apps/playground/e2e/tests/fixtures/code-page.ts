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

/** 偽の実行環境のコマンドを、サーバーを待ち受けたものにする。画面を開く前に呼ぶ。 */
export const fakeListeningCommands = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { __fakeListens: true });
  });
