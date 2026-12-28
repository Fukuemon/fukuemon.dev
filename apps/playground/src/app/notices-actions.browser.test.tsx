import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { INSTALL_FAILED_TITLE } from "../features/ide/session/messages.logic";
import {
  fakeShellTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import type { Startup } from "../features/ide/session/session-state.logic";
import { createStore } from "../shared/store/store";
import { nodeSession, noisySqlSession, renderNode, renderSql } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const narrowOf = (width: number) => width < 768;

const openPanelAction = async (name: string) => {
  fireEvent.click(await screen.findByTestId("playground-code-notice-count"));
  fireEvent.click(within(byId("notice-panel")).getByRole("button", { name }));
};

/** フォーカスのある要素の `data-testid`。body のときは undefined。 */
const focusedId = () => document.activeElement?.getAttribute("data-testid") ?? undefined;

const failingFilesSession = () => {
  const runtime = fakeRuntime({
    files: fakeRuntimeFiles({ write: () => Promise.reject(new Error("書けない")) }),
  });
  const recoveries = createStore(0);
  return {
    recoveries,
    session: nodeSession({
      recoveries,
      runtime: createStore(
        Promise.resolve({
          kind: "running" as const,
          runtime,
          log: createStore([]),
          terminal: fakeShellTerminal(),
        }),
      ),
    }),
  };
};

const createFile = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name: "新しいファイル" }));
  const input = screen.getByRole("textbox", { name: /ファイル/ });
  fireEvent.change(input, { target: { value: name } });
  fireEvent.keyDown(input, { key: "Enter" });
};

const noticeCount = () => screen.queryByTestId("playground-code-notice-count")?.textContent ?? "";

describe("ファイル操作の失敗の通知", () => {
  it.each([
    [1280, 800, false],
    [640, 560, true],
    [1280, 800, true],
    [390, 844, false],
  ])(
    "%d×%d（埋め込み %s）は、やり直しに成功すると消え、成功しなければ残る",
    async (w, h, embedded) => {
      await page.viewport(w, h);
      const { session, recoveries } = failingFilesSession();
      await renderNode({ session, embedded, narrow: narrowOf(w) });
      if (narrowOf(w)) fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
      await createFile("a.txt");
      await waitFor(() => expect(noticeCount()).toContain("ファイルを操作できませんでした"));
      if (narrowOf(w)) fireEvent.click(byId("file-drawer-close"));
      await act(async () => session.restart());
      expect(noticeCount()).toContain("ファイルを操作できませんでした");
      // constraint: 配置を替えて FilesPane を作り直しても消えることを確かめる
      await act(async () => page.viewport(narrowOf(w) ? 1280 : 390, 844));
      act(() => recoveries.set(1));
      await waitFor(() => expect(noticeCount()).not.toContain("ファイルを操作できませんでした"));
    },
  );
});

describe("読み上げ", () => {
  it("npm install の失敗は、プレビューに本文を出し、alert の読み上げは 1 回にする", async () => {
    await page.viewport(1280, 800);
    const startup = createStore<Startup>({ kind: "installing", autoStart: true });
    await renderNode({ session: nodeSession({ startup }), narrow: false });
    await screen.findByTestId("playground-code-booting");
    act(() => startup.set({ kind: "install-failed" }));
    expect(byId("booting").textContent).toContain(INSTALL_FAILED_TITLE);
    const alerts = screen
      .getAllByRole("alert", { hidden: true })
      .filter((element) => element.textContent?.includes(INSTALL_FAILED_TITLE));
    expect(alerts).toHaveLength(1);
  });
});

describe("止まった DB のトランザクション", () => {
  it("Node の教材は、DB が戻っても新しい BEGIN まで通知しない", async () => {
    await page.viewport(1280, 800);
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    await renderNode({
      session: nodeSession({
        database: fakeWorkerSqlDatabase({
          status,
          run: async () => ({ results: [], ms: 0, inTransaction: true }),
        }),
      }),
      sql: true,
      narrow: false,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "SQL" }));
    const run = await screen.findByRole("button", { name: "SQL を実行" });
    await act(async () => fireEvent.click(run));
    const count = () => screen.queryByTestId("playground-code-notice-count")?.textContent ?? "";
    await waitFor(() => expect(count()).toContain("トランザクション中"));

    act(() => status.set({ kind: "stopped", reason: "異常終了" }));
    act(() => status.set({ kind: "ready" }));
    expect(count()).not.toContain("トランザクション中");

    await act(async () => fireEvent.click(run));
    await waitFor(() => expect(count()).toContain("トランザクション中"));
  });
});

describe("ログを見る", () => {
  it.each([
    [1280, 800],
    [390, 844],
  ])("%d×%d で、ログを出す", async (w, h) => {
    await page.viewport(w, h);
    await renderNode({
      session: nodeSession({ startup: createStore<Startup>({ kind: "install-failed" }) }),
      narrow: narrowOf(w),
    });
    if (narrowOf(w)) {
      expect(screen.getByTestId("playground-code-log").checkVisibility()).toBe(false);
    } else {
      fireEvent.click(await screen.findByRole("tab", { name: /コンソール/u }));
      expect(screen.getByTestId("playground-code-log").checkVisibility()).toBe(false);
    }
    await openPanelAction("ログを見る");
    await waitFor(() => expect(byId("log").checkVisibility()).toBe(true));
  });
});

describe("通知の操作の後のフォーカス", () => {
  it.each([false, true])(
    "狭い配置（埋め込み %s）で面から初期の状態に戻すと、「…」へ移す",
    async (embedded) => {
      await page.viewport(390, 844);
      const versionChanged = createStore(true);
      const hasSaved = createStore(true);
      await renderNode({
        session: nodeSession({
          versionChanged,
          hasSaved,
          reset: async () => {
            versionChanged.set(false);
            hasSaved.set(false);
          },
        }),
        embedded,
        narrow: true,
      });
      await openPanelAction("初期の状態に戻す");
      await act(async () => fireEvent.click(byId("reset-dialog-submit")));
      await waitFor(() => expect(focusedId()).toBe("playground-code-menu"));
    },
  );

  it.each([
    [390, 844, false, "playground-code-menu"],
    [1280, 800, false, "playground-code-help"],
    [640, 560, true, "playground-code-menu"],
    [1280, 800, true, "playground-code-help"],
  ])(
    "%d×%d（埋め込み %s）で起動し直して通知が無くなると、%s へ移す",
    async (w, h, embedded, expected) => {
      await page.viewport(w, h);
      const commandFailed = createStore(true);
      await renderNode({
        session: nodeSession({
          commandFailed,
          restart: async () => commandFailed.set(false),
        }),
        embedded,
        narrow: narrowOf(w),
      });
      await openPanelAction("実行環境を起動し直す");
      await waitFor(() => expect(focusedId()).toBe(expected));
    },
  );

  it.each([
    ["「?」にあるときは、ライセンスのリンクへ移す", false, "playground-code-licenses"],
    ["別の要素にあるときは、動かさない", true, "other"],
  ])("起動の失敗で「?」が消えるとき、フォーカスが%s", async (_, moveAway, expected) => {
    await page.viewport(1280, 800);
    const commandFailed = createStore(true);
    const bootFailed = createStore(false);
    await renderNode({
      session: nodeSession({
        commandFailed,
        bootFailed,
        restart: async () => commandFailed.set(false),
      }),
      narrow: false,
    });
    await openPanelAction("実行環境を起動し直す");
    await waitFor(() => {
      if (focusedId() !== "playground-code-help")
        throw new Error("「?」にフォーカスが移っていない");
    });
    const other = screen.getByRole("tab", { name: /コンソール/u });
    if (moveAway) act(() => other.focus());
    act(() => bootFailed.set(true));
    expect({
      helpShown: screen.queryByTestId("playground-code-help") !== null,
      focused: document.activeElement === other ? "other" : focusedId(),
    }).toStrictEqual({ helpShown: false, focused: expected });
  });

  it("ヘッダの無い SQL の埋め込みは、選んでいるタブへ移す", async () => {
    await page.viewport(640, 560);
    const saveFailed = createStore(true);
    await renderSql({
      session: noisySqlSession({
        saveFailed,
        status: createStore({ kind: "ready" } as const),
        inTransaction: createStore(false),
        shown: createStore(undefined),
      }),
      embedded: true,
    });
    // constraint: 開いた直後の入力欄へのフォーカスは、描画の後のフレームで当たるので、済むのを待ってから操作する
    await waitFor(() => expect(document.activeElement?.classList).toContain("cm-content"));
    fireEvent.click(await screen.findByTestId("playground-code-notice-count"));
    fireEvent.click(byId("notice-panel-close"));
    act(() => saveFailed.set(false));
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("tab"));
    expect(document.activeElement?.getAttribute("aria-selected")).toBe("true");
  });
});
