import "../../../playground.css";

import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { htmlElement } from "../../../shared/lib/present.logic";
import { createStore } from "../../../shared/store/store";
import { fakeNodeSession } from "../session/fake-session.adapter";
import type { Startup } from "../session/session-state.logic";
import { NodeLayout } from "./NodeLayout.container";

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  container?.remove();
});

/** npm install を上限で止めた画面を開く。 */
const open = async () => {
  await page.viewport(1280, 800);
  const restart = vi.fn(async () => undefined);
  const busy = createStore(false);
  const session = fakeNodeSession({
    startup: createStore<Startup>({ kind: "install-failed", timedOut: true }),
    restart,
    busy,
  });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  root.render(
    <ToastProvider>
      <NodeLayout
        embedded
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
