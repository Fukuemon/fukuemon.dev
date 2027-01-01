// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { EmbeddedFrameContext } from "../layout/embedded-frame";
import type { TakeoverState } from "./takeover.adapter";
import { useFocusInputAfterTakeover } from "./useTakeover";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Screen = { embedded?: boolean; returns?: "more" | "tabs" };

function Probe({ state, returns = "more" }: { state: TakeoverState } & Screen) {
  const root = useRef<HTMLDivElement>(null);
  useFocusInputAfterTakeover(state, root);
  return (
    <>
      <div ref={root}>
        <textarea aria-label="SQL" className="cm-content" />
      </div>
      <textarea aria-label="コード" />
      <button type="button">このタブで使う</button>
      {returns === "more" ? (
        <div data-notice-return="more">
          <button type="button">その他</button>
        </div>
      ) : (
        <div data-notice-return="tabs">
          <button aria-selected="true" role="tab" type="button">
            SQL のタブ
          </button>
          <button type="button">テーブル</button>
        </div>
      )}
    </>
  );
}

/** from にフォーカスを置いて切り替えを始め、成功する前に to へ移したときの、成功した後のフォーカスを返す。 */
const focusedAfterTakeover = async (
  from: () => HTMLElement,
  to?: () => HTMLElement,
  { embedded = false, returns }: Screen = {},
) => {
  const probe = (state: TakeoverState) => (
    <EmbeddedFrameContext value={embedded}>
      <Probe state={state} {...(returns && { returns })} />
    </EmbeddedFrameContext>
  );
  const view = render(probe({ phase: "idle", count: 0 }));
  from().focus();
  view.rerender(probe({ phase: "taking", count: 0 }));
  to?.().focus();
  view.rerender(probe({ phase: "idle", count: 1 }));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;
};

const pressed = () => screen.getByRole("button", { name: "このタブで使う" });
const code = () => screen.getByRole("textbox", { name: "コード" });

it("押したボタンにフォーカスがあるときは、SQL の入力欄へ移す", async () => {
  expect(await focusedAfterTakeover(pressed)).toBe("SQL");
});

it("body にフォーカスがあるときは、SQL の入力欄へ移す", async () => {
  expect(await focusedAfterTakeover(() => document.body)).toBe("SQL");
});

it("通知の戻し先にフォーカスがあるときは、SQL の入力欄へ移す", async () => {
  const returned = () => screen.getByRole("button", { name: "その他" });
  expect(await focusedAfterTakeover(pressed, returned)).toBe("SQL");
});

it("待つ間に別の欄へ移ったときは、フォーカスを移さない", async () => {
  expect(await focusedAfterTakeover(pressed, code)).toBe("コード");
});

it("切り替えを始めたときに入力していた欄からは、フォーカスを移さない", async () => {
  expect(await focusedAfterTakeover(code)).toBe("コード");
});

const named = (role: "button" | "tab", name: string) => () => screen.getByRole(role, { name });

it("戻し先が選んでいるタブの画面では、そのタブから SQL の入力欄へ移す", async () => {
  const tab = named("tab", "SQL のタブ");
  expect(await focusedAfterTakeover(pressed, tab, { returns: "tabs" })).toBe("SQL");
});

it("戻し先の囲みの中でも、別のボタンからはフォーカスを移さない", async () => {
  const other = named("button", "テーブル");
  expect(await focusedAfterTakeover(pressed, other, { returns: "tabs" })).toBe("テーブル");
});

it("記事の枠がフォーカスを持たないときは、フォーカスを移さない", async () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  expect(await focusedAfterTakeover(pressed, undefined, { embedded: true })).toBe("このタブで使う");
});

it("記事の枠がフォーカスを持つときは、SQL の入力欄へ移す", async () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  expect(await focusedAfterTakeover(pressed, undefined, { embedded: true })).toBe("SQL");
});

it("単独の画面では、文書がフォーカスを持たなくても SQL の入力欄へ移す", async () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  expect(await focusedAfterTakeover(pressed)).toBe("SQL");
});
