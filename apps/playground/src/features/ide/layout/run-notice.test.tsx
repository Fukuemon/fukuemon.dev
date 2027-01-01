// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStore } from "../../../shared/store/store";
import { ServerFailureAnnouncer } from "./ServerFailureAnnouncer.container";
import { fakeNodeSession } from "../session/fake-session.adapter";
import { BOOTING_TITLE, RUN_STARTED_TITLE, SERVER_FAILED_TITLE } from "../session/messages.logic";
import type { ServerFailure, Startup } from "../session/session-state.logic";
import { runNoticeStore } from "../state/run-notice.adapter";
import { useRunNotice } from "../controls/useRunNotice";

const STARTED = "playground-code-run-started";
const FAILED = "playground-code-run-failed";

function renderRunNotice({ previewShown = false } = {}) {
  const serverFailure = createStore<ServerFailure | undefined>(undefined);
  const startFailures = createStore(0);
  const screenShown = createStore(false);
  const session = fakeNodeSession({
    serverFailure,
    startFailures,
    screenShown,
    startup: createStore<Startup>({ kind: "started" }),
  });
  const run = vi.fn();
  const showLog = vi.fn();
  function Probe() {
    const { runWithNotice } = useRunNotice(session, run, showLog);
    return <button aria-label="press" data-testid="press" onClick={runWithNotice} type="button" />;
  }
  render(
    <ToastProvider>
      <Probe />
      <ServerFailureAnnouncer session={session} />
      {previewShown && <input data-testid="playground-code-url" />}
      <ToastViewport />
    </ToastProvider>,
  );
  const url = document.querySelector('[data-testid="playground-code-url"]');
  if (url) url.checkVisibility = () => true;
  return {
    run,
    showLog,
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

/** 読み上げの領域に入っている文のうち、text を含むものの数。 */
const announced = (text: string) =>
  [...document.querySelectorAll('[role="alert"], output')].filter((region) =>
    region.textContent?.includes(text),
  ).length;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  runNoticeStore.set(undefined);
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
});
