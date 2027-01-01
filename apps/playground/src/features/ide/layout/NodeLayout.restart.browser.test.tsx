import "../../../playground.css";

import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { htmlElement } from "../../../shared/lib/present.logic";
import { createStore } from "../../../shared/store/store";
import { fakeNodeSession, fakeRuntime, fakeShellTerminal } from "../session/fake-session.adapter";
import type { NodeSession } from "../session/session.adapter";
import type { RuntimeResult, Startup } from "../session/session-state.logic";
import { NodeLayout } from "./NodeLayout.container";

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  container?.remove();
});

/** npm install を上限で止めた画面を開く。 */
const open = async ({
  embedded = true,
  session: overrides = {},
}: { embedded?: boolean; session?: Partial<NodeSession> } = {}) => {
  await page.viewport(1280, 800);
  const restart = vi.fn(async () => undefined);
  const busy = createStore(false);
  const session = fakeNodeSession({
    startup: createStore<Startup>({ kind: "install-failed", timedOut: true }),
    restart,
    busy,
    ...overrides,
  });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  root.render(
    <ToastProvider>
      <NodeLayout
        embedded={embedded}
        panes={{ node: true, sql: false }}
        selection={parseRuntimes("?runtimes=node")}
        session={session}
      />
      <ToastViewport />
    </ToastProvider>,
  );
  const button = () =>
    document.querySelector<HTMLElement>('[data-testid="playground-code-install-timeout-restart"]');
  await expect.poll(button).not.toBeNull();
  const url = () => document.querySelector('[data-testid="playground-code-url"]');
  return { session, restart, busy, button: () => htmlElement(button()), url };
};

/** Tab キーを押して、フォーカスを target に移す。 */
const tabTo = async (target: HTMLElement) => {
  for (let count = 0; count < 100 && document.activeElement !== target; count += 1) {
    await userEvent.tab();
  }
  expect(document.activeElement).toBe(target);
};

describe("上限で止めたときの、プレビューのペインの再起動のボタン", () => {
  it("押すと再起動を 1 回呼び、マウスで押したときは URL の欄にフォーカスを移さない", async () => {
    const screen = await open();
    expect(screen.url()).not.toBeNull();

    await userEvent.click(screen.button());

    expect(screen.restart).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(screen.url());
  });

  it("キーボードで押すと、フォーカスを URL の欄に移す", async () => {
    const screen = await open();
    await tabTo(screen.button());

    await userEvent.keyboard("{Enter}");

    expect(screen.restart).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.url());
  });

  it("確定の途中に押すと、「初期の状態に戻しています」の知らせを 1 件だけ出す", async () => {
    const screen = await open();
    screen.session.pendingReset.state.set("committing");

    await userEvent.click(screen.button());
    await userEvent.click(screen.button());

    const notices = () => document.querySelectorAll('[data-testid="playground-code-resetting"]');
    await expect.poll(() => notices()[0]?.textContent ?? "").toContain("初期の状態に戻しています");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(notices()).toHaveLength(1);
  });

  it("起動し直しの途中は押せない", async () => {
    const screen = await open();
    screen.busy.set(true);
    await expect.poll(() => screen.button().getAttribute("aria-disabled")).toBe("true");

    await userEvent.click(screen.button(), { force: true });

    expect(screen.restart).not.toHaveBeenCalled();
  });
});

/** 起動済みの実行環境の結果を作る。 */
const running = () => ({
  kind: "running" as const,
  runtime: fakeRuntime(),
  log: createStore([]),
  terminal: fakeShellTerminal(),
});

/** npm install を上限で止めた単独のページを開く。relaunch は起動し直しを始め、finishRelaunch は起動し直しを終える。 */
const openStandalone = async ({ relaunches = true, hides = true } = {}) => {
  const first = running();
  const runtime = createStore<Promise<RuntimeResult>>(Promise.resolve(first));
  const busy = createStore(false);
  const startup = createStore<Startup>({ kind: "install-failed", timedOut: true });
  let finish = () => {};
  const relaunch = () => {
    busy.set(true);
    startup.set({ kind: "installing", autoStart: false });
    const next = new Promise<RuntimeResult>((resolve) => {
      finish = () => resolve(running());
    });
    runtime.set(next);
    void next.then(() => busy.set(false));
  };
  const screen = await open({
    embedded: false,
    session: {
      runtime,
      busy,
      startup,
      workspace: createStore(first),
      restart: vi.fn(async () => {
        if (!relaunches) return;
        if (hides) relaunch();
        else busy.set(true);
      }),
    },
  });
  const urlShown = () => screen.url()?.checkVisibility() === true;
  /** 起動し直しを終えて、エディタがフォーカスを置くフレームの後まで待つ。 */
  const finishRelaunch = async () => {
    await expect.poll(urlShown).toBe(false);
    finish();
    await expect.poll(urlShown).toBe(true);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };
  const outside = document.createElement("button");
  container?.before(outside);
  return { ...screen, busy, relaunch, finishRelaunch, urlShown, outside };
};

/** 読み込みの表示にある、見えている URL の欄。 */
const fallbackUrl = () =>
  htmlElement(
    [...document.querySelectorAll('[data-testid="playground-code-url"]')].find((input) =>
      input.checkVisibility(),
    ),
  );

const pressByKeyboard = async (button: HTMLElement) => {
  await tabTo(button);
  await userEvent.keyboard("{Enter}");
};

describe("単独のページで起動し直した後のフォーカス", () => {
  afterEach(() => document.querySelector("body > button")?.remove());

  it("キーボードで押すと、起動し直した後に URL の欄にある", async () => {
    const screen = await openStandalone();

    await pressByKeyboard(screen.button());
    await screen.finishRelaunch();

    expect(document.activeElement).toBe(screen.url());
  });

  it("マウスで押すと、URL の欄に移らない", async () => {
    const screen = await openStandalone();

    await userEvent.click(screen.button());
    await screen.finishRelaunch();

    expect(document.activeElement).not.toBe(screen.url());
  });

  it("待つ間にほかへ移したフォーカスは動かさない", async () => {
    const screen = await openStandalone();

    await pressByKeyboard(screen.button());
    await expect.poll(screen.urlShown).toBe(false);
    screen.outside.focus();
    await screen.finishRelaunch();

    expect(document.activeElement).toBe(screen.outside);
  });

  it("待つ間に読み込みの表示の URL の欄へ移っても、起動し直した後に URL の欄にある", async () => {
    const screen = await openStandalone();

    await pressByKeyboard(screen.button());
    await expect.poll(screen.urlShown).toBe(false);
    const fallback = fallbackUrl();
    fallback.focus();
    expect(document.activeElement).toBe(fallback);
    await screen.finishRelaunch();

    expect(document.activeElement).toBe(screen.url());
  });

  it("押した直後、ペインが隠れる前に Tab で再起動のボタンへ移っても、起動し直した後に URL の欄にある", async () => {
    const screen = await openStandalone({ hides: false });

    await pressByKeyboard(screen.button());
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.button());
    screen.relaunch();
    await screen.finishRelaunch();

    expect(document.activeElement).toBe(screen.url());
  });

  it("busy が false に戻ってから、ペインを再び表示するまでに読み込みの表示の URL の欄へ移っても、URL の欄にある", async () => {
    const screen = await openStandalone();

    await pressByKeyboard(screen.button());
    await expect.poll(screen.urlShown).toBe(false);
    screen.busy.set(false);
    const fallback = fallbackUrl();
    fallback.focus();
    expect(document.activeElement).toBe(fallback);
    await screen.finishRelaunch();

    expect(document.activeElement).toBe(screen.url());
  });

  it("戻した後の別の起動し直しでは、URL の欄に移さない", async () => {
    const screen = await openStandalone();
    await pressByKeyboard(screen.button());
    await screen.finishRelaunch();

    htmlElement(document.activeElement).blur();
    screen.relaunch();
    await screen.finishRelaunch();

    expect(document.activeElement).not.toBe(screen.url());
  });

  it("起動し直さなかったときの印は、後の起動し直しに残らない", async () => {
    const screen = await openStandalone({ relaunches: false });
    await pressByKeyboard(screen.button());

    screen.outside.focus();
    screen.outside.blur();
    screen.relaunch();
    await screen.finishRelaunch();

    expect(document.activeElement).not.toBe(screen.url());
  });
});
