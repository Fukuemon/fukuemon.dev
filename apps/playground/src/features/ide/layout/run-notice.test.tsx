// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import type { BootFailureReason } from "@fukuemon/node-runtime";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStore } from "../../../shared/store/store";
import { ServerFailureAnnouncer } from "./ServerFailureAnnouncer.container";
import { fakeNodeSession, fakeShellTerminal } from "../session/fake-session.adapter";
import {
  BOOTING_TITLE,
  RUN_STARTED_TITLE,
  SERVER_FAILED_TITLE,
  bootFailureToast,
} from "../session/messages.logic";
import type { ServerFailure, Startup, WorkspaceState } from "../session/session-state.logic";
import { readFailureStore, runNoticedStore } from "../state/run-notice.adapter";
import { useRunNotice } from "../controls/useRunNotice";

const STARTED = "playground-code-run-started";
const FAILED = "playground-code-run-failed";

function renderRunNotice({ previewShown = false } = {}) {
  const launches = createStore(0);
  const launch = () => launches.set(launches.getSnapshot() + 1);
  const startup = createStore<Startup>({ kind: "started" });
  const workspace = createStore<WorkspaceState>({
    log: createStore([]),
    terminal: fakeShellTerminal(),
  });
  const serverFailure = createStore<ServerFailure | undefined>(undefined);
  const startFailures = createStore(0);
  const screenShown = createStore(false);
  const session = fakeNodeSession({
    serverFailure,
    startFailures,
    screenShown,
    startup,
    launches,
    workspace,
  });
  let settle: ((started: boolean) => void) | undefined;
  const run = vi.fn((onSettled?: (started: boolean) => void) => {
    settle = onSettled;
    launch();
  });
  const showLog = vi.fn();
  function Probe() {
    const { runWithNotice } = useRunNotice(session, run, showLog);
    return <button aria-label="press" data-testid="press" onClick={runWithNotice} type="button" />;
  }
  render(
    <ToastProvider>
      <Probe />
      <ServerFailureAnnouncer session={session} />
      <input data-testid="playground-code-url" />
      <ToastViewport />
    </ToastProvider>,
  );
  let shown = previewShown;
  screen.getByTestId("playground-code-url").checkVisibility = () => shown;
  const spoken = recordSpoken();
  return {
    spoken,
    showPreview: () => {
      shown = true;
    },
    launch: () => act(launch),
    setStartup: (next: Startup) => act(() => startup.set(next)),
    failBoot: (reason: BootFailureReason) =>
      act(() => workspace.set({ ...workspace.getSnapshot(), reason })),
    clearBootFailure: () =>
      act(() => {
        const { log, terminal } = workspace.getSnapshot();
        workspace.set({ log, terminal });
      }),
    run,
    showLog,
    startPendingReset: () => act(() => session.pendingReset.start()),
    settle: (started: boolean) => act(() => settle?.(started)),
    removeCheckVisibility: () => {
      Reflect.set(screen.getByTestId("playground-code-url"), "checkVisibility", undefined);
    },
    press: () => {
      fireEvent.click(screen.getByTestId("press"));
    },
    fail: () =>
      act(() => {
        const count = startFailures.getSnapshot() + 1;
        serverFailure.set({ kind: "exited", startFailures: count });
        startFailures.set(count);
      }),
    showScreen: () => act(() => screenShown.set(true)),
    clearFailure: () => act(() => serverFailure.set(undefined)),
  };
}

/** 読み上げの領域に文が入るたびに記録し、text を含む文が入った回数を返す関数を作る。 */
const recordSpoken = () => {
  const texts: string[] = [];
  const record = (records: MutationRecord[]) => {
    for (const { target, addedNodes } of records) {
      if (!(target instanceof Element) || !target.matches('[role="alert"], output')) continue;
      for (const node of addedNodes) texts.push(node.textContent ?? "");
    }
  };
  const observer = new MutationObserver(record);
  observer.observe(document.body, { childList: true, subtree: true });
  return (text: string) => {
    record(observer.takeRecords());
    return texts.filter((spoken) => spoken.includes(text)).length;
  };
};

/** 読み上げの領域に入っている文のうち、text を含むものの数。 */
const announced = (text: string) =>
  [...document.querySelectorAll('[role="alert"], output')].filter((region) =>
    region.textContent?.includes(text),
  ).length;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  runNoticedStore.set(false);
  readFailureStore.set(undefined);
});

describe("useRunNotice", () => {
  it("プレビューが隠れているときに押すと、実行を始め、開始の Toast を出して、起動中の題は読まないこと", () => {
    const view = renderRunNotice();
    view.press();
    expect(view.run).toHaveBeenCalledOnce();
    expect(screen.getByTestId(STARTED).textContent).toContain(RUN_STARTED_TITLE);
    expect(announced(BOOTING_TITLE)).toBe(0);
  });

  it("プレビューが見えているときは、Toast を出さず、起動中の題を読むこと", () => {
    const view = renderRunNotice({ previewShown: true });
    view.press();
    view.fail();
    expect(screen.queryByTestId(STARTED)).toBeNull();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(announced(SERVER_FAILED_TITLE)).toBe(1);
  });

  it("確定待ちで押すと、確定して実行が始まるまで開始の Toast を出さないこと", () => {
    const view = renderRunNotice();
    view.startPendingReset();
    view.press();
    expect(screen.queryByTestId(STARTED)).toBeNull();
    view.settle(true);
    expect(screen.getByTestId(STARTED).textContent).toContain(RUN_STARTED_TITLE);
    view.fail();
    expect(screen.getByTestId(FAILED).textContent).toContain(SERVER_FAILED_TITLE);
  });

  it("確定待ちで押して確定できないと、開始の Toast を出さず、後の失敗も Toast にしないこと", () => {
    const view = renderRunNotice();
    view.startPendingReset();
    view.press();
    view.settle(false);
    view.fail();
    expect(screen.queryByTestId(STARTED)).toBeNull();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(announced(SERVER_FAILED_TITLE)).toBe(1);
  });

  it("確定を待つ間にほかの実行が始まると、開始の Toast を出さないこと", () => {
    const view = renderRunNotice();
    view.startPendingReset();
    view.press();
    view.launch();
    view.settle(true);
    expect(screen.queryByTestId(STARTED)).toBeNull();
  });

  it("確定を待つ間に画面が出ると、確定の後に開始の Toast を出さないこと", () => {
    const view = renderRunNotice();
    view.startPendingReset();
    view.press();
    view.showScreen();
    view.settle(true);
    expect(screen.queryByTestId(STARTED)).toBeNull();
  });

  it.each([
    ["サーバー", (view: ReturnType<typeof renderRunNotice>) => view.fail()],
    ["実行環境", (view: ReturnType<typeof renderRunNotice>) => view.failBoot("failed")],
  ])(
    "確定を待つ間に%sの起動に失敗すると、失敗の Toast を残し、確定の後に開始の Toast を出さないこと",
    (_, fail) => {
      const view = renderRunNotice();
      view.startPendingReset();
      view.press();
      fail(view);
      view.settle(true);
      expect(screen.queryByTestId(STARTED)).toBeNull();
      expect(screen.getByTestId(FAILED)).toBeTruthy();
    },
  );

  it("checkVisibility が無いブラウザでは、見えているとみなして実行すること", () => {
    const view = renderRunNotice();
    view.removeCheckVisibility();
    view.press();
    expect(view.run).toHaveBeenCalledOnce();
    expect(screen.queryByTestId(STARTED)).toBeNull();
  });

  it("起動に失敗すると、失敗の Toast を出し、題を 1 回だけ読むこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    expect(screen.getByTestId(FAILED).textContent).toContain(SERVER_FAILED_TITLE);
    expect(announced(SERVER_FAILED_TITLE)).toBe(1);
  });

  it("失敗の Toast の「ログを見る」を押すと、ログを出して Toast を消すこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    fireEvent.click(screen.getByRole("button", { name: "ログを見る" }));
    expect(view.showLog).toHaveBeenCalledOnce();
    expect(screen.queryByTestId(FAILED)).toBeNull();
  });

  it("押していない失敗は、Toast を出さず、題を読むこと", () => {
    const view = renderRunNotice();
    view.fail();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(announced(SERVER_FAILED_TITLE)).toBe(1);
  });

  it("画面が出た後の失敗は、Toast にしないこと", () => {
    const view = renderRunNotice();
    view.press();
    view.showScreen();
    view.fail();
    expect(screen.queryByTestId(FAILED)).toBeNull();
  });

  it("失敗の Toast は、もう一度押すと消えること", () => {
    const view = renderRunNotice();
    vi.useFakeTimers();
    view.press();
    view.fail();
    view.press();
    // constraint: 開始の Toast が消えた後に、前の失敗の Toast が戻らないことを見る
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.queryByTestId(FAILED)).toBeNull();
  });

  it("失敗の Toast は、起動し直して失敗が消えると消えること", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    view.clearFailure();
    expect(screen.queryByTestId(FAILED)).toBeNull();
  });

  it("失敗の後に、ほかの経路で実行するか起動し直した後の失敗は、Toast にせず、題を読むこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    view.launch();
    view.clearFailure();
    view.fail();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(view.spoken(SERVER_FAILED_TITLE)).toBe(2);
  });

  it("失敗が出たまま、プレビューが見える配置で押した後の失敗は、Toast にしないこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    view.showPreview();
    view.press();
    expect(view.spoken(SERVER_FAILED_TITLE)).toBe(1);
    view.clearFailure();
    view.fail();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(view.spoken(SERVER_FAILED_TITLE)).toBe(2);
  });

  it("npm install の失敗の後に起動し直すと、起動中の題を読むこと", () => {
    const view = renderRunNotice();
    view.press();
    view.setStartup({ kind: "install-failed" });
    view.launch();
    view.setStartup({ kind: "installing", autoStart: false });
    expect(view.spoken(BOOTING_TITLE)).toBe(1);
  });

  it("失敗の後に画面が出ると、失敗の Toast を消し、題を読み直さないこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    view.showScreen();
    expect(screen.queryByTestId(FAILED)).toBeNull();
    expect(view.spoken(SERVER_FAILED_TITLE)).toBe(1);
  });

  it.each(["failed", "timeout"] as const)(
    "実行環境を起動できない理由が %s のときは、失敗の Toast を出して 1 回だけ読み、起動し直すと消すこと",
    (reason) => {
      const view = renderRunNotice();
      const title = bootFailureToast(reason)?.title ?? "";
      view.press();
      view.failBoot(reason);
      expect(screen.getByTestId(FAILED).textContent).toContain(title);
      expect(view.spoken(title)).toBe(1);
      view.launch();
      view.clearBootFailure();
      expect(screen.queryByTestId(FAILED)).toBeNull();
      view.failBoot(reason);
      expect(screen.queryByTestId(FAILED)).toBeNull();
    },
  );

  it("1 回の実行で、開始と失敗の題を 1 回ずつ読み、起動中の題は読まないこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    expect([RUN_STARTED_TITLE, SERVER_FAILED_TITLE, BOOTING_TITLE].map(view.spoken)).toStrictEqual([
      1, 1, 0,
    ]);
  });

  it("失敗する前に続けて押しても、失敗の題は 1 回だけ読むこと", () => {
    const view = renderRunNotice();
    view.press();
    view.press();
    view.fail();
    expect([RUN_STARTED_TITLE, SERVER_FAILED_TITLE, BOOTING_TITLE].map(view.spoken)).toStrictEqual([
      2, 1, 0,
    ]);
  });

  it("失敗の直後に押し直すと、実行ごとに開始と失敗の題を 1 回ずつ読むこと", () => {
    const view = renderRunNotice();
    view.press();
    view.fail();
    view.press();
    expect([RUN_STARTED_TITLE, SERVER_FAILED_TITLE].map(view.spoken)).toStrictEqual([2, 1]);
    view.clearFailure();
    view.fail();
    expect([RUN_STARTED_TITLE, SERVER_FAILED_TITLE, BOOTING_TITLE].map(view.spoken)).toStrictEqual([
      2, 2, 0,
    ]);
  });
});
