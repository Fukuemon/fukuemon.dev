import type { DatabaseStatus } from "@fukuemon/sql-runtime";
// @vitest-environment jsdom
import { ToastProvider } from "@fukuemon/ui";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";

import { createStore } from "../../../shared/store/store";
import type { NodeSession } from "../session/session.adapter";
import type { Startup } from "../session/session-state.logic";
import { canRun, useToolbar } from "./useToolbar";
import { fakeNodeSession, fakeWorkerSqlDatabase } from "../session/fake-session.adapter";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fakeSession = ({
  run = vi.fn(async () => undefined),
  reset = vi.fn(async () => undefined),
  written = true,
}: {
  run?: () => Promise<void>;
  reset?: () => Promise<void>;
  written?: boolean;
} = {}) =>
  fakeNodeSession({
    run,
    reset,
    databaseWritten: createStore(written),
    busy: createStore(false),
    startup: createStore<Startup>({ kind: "started" }),
    hasSaved: createStore(true),
    versionChanged: createStore(false),
    saveFailed: createStore(false),
    overLimit: createStore(false),
    savePending: createStore(false),
    commandFailed: createStore(false),
    restartWarning: createStore(undefined),
    bootFailed: createStore(false),
    reloadNotice: createStore(undefined),
  });

function Harness({ session, narrow }: { session: NodeSession; narrow: boolean }) {
  const { run, runRef, openConfirm, cancelConfirm, reset, confirming, resetting, resetFailure } =
    useToolbar(session, narrow);
  return (
    <>
      <button data-testid="run" onClick={() => run()} ref={runRef} type="button">
        実行
      </button>
      <button data-testid="open" onClick={openConfirm} type="button">
        開く
      </button>
      <button data-testid="cancel" onClick={cancelConfirm} type="button">
        取り消す
      </button>
      <button data-testid="reset" onClick={reset} type="button">
        戻す
      </button>
      <output data-testid="state">
        {JSON.stringify({ confirming, resetting, resetFailure: resetFailure ?? null })}
      </output>
    </>
  );
}

const isFlags = (value: unknown): value is Record<string, boolean | string | null> =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every(
    (flag) => flag === null || typeof flag === "boolean" || typeof flag === "string",
  );

describe("useToolbar", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const press = (testId: string) =>
    act(() => {
      const button = container.querySelector<HTMLButtonElement>(`[data-testid=${testId}]`);
      button?.focus();
      button?.click();
    });
  const state = (): Record<string, boolean | string | null> => {
    const flags: unknown = JSON.parse(
      container.querySelector("[data-testid=state]")?.textContent ?? "{}",
    );
    assert(isFlags(flags));
    return flags;
  };
  const render = (session: NodeSession, narrow: boolean) =>
    act(() =>
      root.render(
        <ToastProvider>
          <Harness narrow={narrow} session={session} />
        </ToastProvider>,
      ),
    );

  it("実行を押すと起動のコマンドを実行し、失敗しても例外を外へ投げない", async () => {
    const run = vi.fn(async () => {
      throw new Error("failed");
    });
    render(fakeSession({ run }), false);
    await act(async () => {
      press("run");
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("確認を開いて取り消すと、確認を閉じる", () => {
    render(fakeSession(), false);
    press("open");
    const opened = state()["confirming"];
    press("cancel");
    expect({ opened, closed: state()["confirming"] }).toStrictEqual({
      opened: true,
      closed: false,
    });
  });

  it("DB を書き換えていないときは、確認を出さずに確定待ちにする", () => {
    const session = fakeSession({ written: false });
    render(session, false);
    press("open");
    expect([state()["confirming"], session.pendingReset.state.getSnapshot()]).toStrictEqual([
      false,
      "pending",
    ]);
  });

  it("広い配置で戻せたときは、確認を閉じた後に実行のボタンへフォーカスを移す", async () => {
    const reset = vi.fn(async () => undefined);
    render(fakeSession({ reset }), false);
    press("open");
    await act(async () => {
      press("reset");
    });
    expect({
      reset: reset.mock.calls.length,
      state: state(),
      focused: document.activeElement?.getAttribute("data-testid"),
    }).toStrictEqual({
      reset: 1,
      state: { confirming: false, resetting: false, resetFailure: null },
      focused: "run",
    });
  });

  it("狭い配置で戻せたときは、フォーカスを移さない", async () => {
    render(fakeSession(), true);
    press("open");
    await act(async () => {
      press("reset");
    });
    expect({
      state: state(),
      focused: document.activeElement?.getAttribute("data-testid") ?? null,
    }).toStrictEqual({
      state: { confirming: false, resetting: false, resetFailure: null },
      focused: "reset",
    });
  });

  it("戻している間は resetting を true にし、戻せなかったときは resetFailure を other にして確認を閉じる", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let fail: (reason: unknown) => void = () => undefined;
    const reset = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        }),
    );
    render(fakeSession({ reset }), false);
    press("open");
    press("reset");
    const during = state();
    await act(async () => {
      fail(new Error("cannot clear"));
    });
    const logged: unknown = error.mock.calls[0]?.[0];
    expect({
      during,
      after: state(),
      focused: document.activeElement?.getAttribute("data-testid") ?? null,
      logged,
    }).toStrictEqual({
      during: { confirming: true, resetting: true, resetFailure: null },
      after: { confirming: false, resetting: false, resetFailure: "other" },
      focused: "reset",
      logged: "初期の状態に戻せない",
    });
  });

  it("別のタブが DB を使っていて戻せなかったときは、resetFailure を in-use にする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const session = fakeSession({ reset: () => Promise.reject(new Error("in use")) });
    render(
      {
        ...session,
        database: fakeWorkerSqlDatabase({ status: createStore({ kind: "in-use" }) }),
      },
      false,
    );
    press("open");
    await act(async () => {
      press("reset");
    });
    expect(state()["resetFailure"]).toBe("in-use");
  });

  it.each([
    ["別のタブが理由の失敗は、使えるようになると消す", "in-use", null],
    ["ほかの失敗は、DB の状態が変わっても残す", "ready", "other"],
  ] as const)("%s", async (_, kind, expected) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const status = createStore<DatabaseStatus>({ kind });
    const session = fakeSession({ reset: () => Promise.reject(new Error("reset")) });
    render({ ...session, database: fakeWorkerSqlDatabase({ status }) }, false);
    press("open");
    await act(async () => {
      press("reset");
    });
    await act(async () => status.set({ kind: "ready" }));
    expect(state()["resetFailure"] ?? null).toBe(expected);
  });
});

describe("canRun", () => {
  it.each<[Startup, boolean]>([
    [{ kind: "idle" }, true],
    [{ kind: "waiting-run" }, true],
    [{ kind: "started" }, true],
    [{ kind: "installing", autoStart: false }, false],
    [{ kind: "install-failed" }, false],
  ])("%o では %s を返す", (startup, expected) => {
    expect(canRun(startup)).toBe(expected);
  });

  it("起動不可のときは startup が idle でも useToolbar の canRun は false を返す", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const session = fakeNodeSession({
      startup: createStore<Startup>({ kind: "idle" }),
      bootFailed: createStore(true),
    });
    function Probe() {
      const { canRun: allowed } = useToolbar(session, false);
      return <output data-testid="can-run">{String(allowed)}</output>;
    }
    act(() =>
      root.render(
        <ToastProvider>
          <Probe />
        </ToastProvider>,
      ),
    );
    expect(container.querySelector("[data-testid=can-run]")?.textContent).toBe("false");
    act(() => root.unmount());
    container.remove();
  });
});
