// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it } from "vitest";

import type { TakeoverState } from "./takeover.adapter";
import { useFocusInputAfterTakeover } from "./useTakeover";

afterEach(cleanup);

function Probe({ state }: { state: TakeoverState }) {
  const root = useRef<HTMLDivElement>(null);
  useFocusInputAfterTakeover(state, root);
  return (
    <>
      <div ref={root}>
        <textarea aria-label="SQL" className="cm-content" />
      </div>
      <textarea aria-label="コード" />
      <button type="button">このタブで使う</button>
      <div data-notice-return="more">
        <button type="button">その他</button>
      </div>
    </>
  );
}

/** from にフォーカスを置いて切り替えを始め、成功する前に to へ移したときの、成功した後のフォーカスを返す。 */
const focusedAfterTakeover = async (from: () => HTMLElement, to?: () => HTMLElement) => {
  const view = render(<Probe state={{ phase: "idle", count: 0 }} />);
  from().focus();
  view.rerender(<Probe state={{ phase: "taking", count: 0 }} />);
  to?.().focus();
  view.rerender(<Probe state={{ phase: "idle", count: 1 }} />);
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
