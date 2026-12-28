import "../../../playground.css";

import { createOutputLog } from "@fukuemon/node-runtime";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { htmlElement } from "../../../shared/lib/present.logic";
import { fakeShellTerminal } from "../session/fake-session.adapter";
import { TerminalView } from "./TerminalView.container";

const theme = { name: "light" as const, type: "light" as const, colors: {}, tokenColors: [] };
const LEAVE_KEY = /Mac/.test(navigator.platform)
  ? "{Shift>}{Alt>}m{/Alt}{/Shift}"
  : "{Control>}m{/Control}";

/** xterm.js が開いた直後の行の数。 */
const DEFAULT_ROWS = 24;

afterEach(cleanup);

/** 前後にボタンを置いた、出力で下端まで埋まった端末を出す。 */
const show = async () => {
  const output = createOutputLog();
  output.append(Array.from({ length: 100 }, (_, index) => `line ${index}`).join("\r\n"));
  const { container } = render(
    <>
      <button type="button">前</button>
      <div style={{ blockSize: 310, display: "flex", flexDirection: "column" }}>
        <TerminalView shell={fakeShellTerminal({ output })} theme={theme} />
      </div>
      <button type="button">後</button>
    </>,
  );
  await expect.poll(() => container.querySelector(".xterm-rows")?.textContent).toContain("line 99");
  const input = htmlElement(container.querySelector(".xterm-helper-textarea"));
  const xterm = htmlElement(container.querySelector(".xterm"));
  const before = htmlElement(container.querySelector("button"));
  const frame = htmlElement(xterm.parentElement);
  // constraint: 端末の大きさは、開いた後の ResizeObserver の通知で決まる。決まる前は 24 行で、面からはみ出す
  await expect
    .poll(() => frame.querySelectorAll(".xterm-rows > div").length)
    .toBeLessThan(DEFAULT_ROWS);
  return { before, input, frame };
};

const inTerminal = (frame: HTMLElement) => frame.contains(document.activeElement);

describe("ターミナルから外へ抜ける", () => {
  it.each([
    ["Tab", false],
    ["Shift+Tab", true],
  ])("入り直しても、案内のキーと %s で外へ移る", async (_, shift) => {
    const { input, frame } = await show();
    const left: boolean[] = [];
    input.focus();
    for (let round = 0; round < 2; round++) {
      await userEvent.keyboard(LEAVE_KEY);
      await userEvent.tab({ shift });
      left.push(!inTerminal(frame));
      input.focus();
    }
    expect(left).toStrictEqual([true, true]);
  });

  it("端末がフォーカスを持ったままの focusout では、案内のキーの指定を残す", async () => {
    const { input, frame } = await show();
    input.focus();
    await userEvent.keyboard(LEAVE_KEY);
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    await userEvent.tab();
    expect(inTerminal(frame)).toBe(false);
  });
});

describe("ターミナルの面", () => {
  it.each([
    [1280, 800],
    [390, 844],
  ])("幅 %i では、案内の出し入れで行の高さも端末の行の数も変えない", async (width, height) => {
    await page.viewport(width, height);
    const { input, frame } = await show();
    const hint = htmlElement(
      document.querySelector('[data-testid="playground-code-terminal-leave-hint"]'),
    );
    const measure = () => ({
      hint: hint.offsetHeight,
      rows: frame.querySelectorAll(".xterm-rows > div").length,
      top: htmlElement(frame.querySelector(".xterm-screen")).getBoundingClientRect().top,
      overlap: hint.getBoundingClientRect().bottom > frame.getBoundingClientRect().top,
    });
    const empty = { ...measure(), text: hint.textContent, hidden: hint.ariaHidden };
    input.focus();
    await expect.poll(() => hint.textContent).toContain("外へ移れます");
    expect({ ...measure(), clipped: hint.scrollWidth > hint.clientWidth }).toStrictEqual({
      hint: empty.hint,
      rows: empty.rows,
      top: empty.top,
      overlap: false,
      clipped: false,
    });
    expect([empty.text, empty.hidden, empty.hint > 0]).toStrictEqual(["", "true", true]);
  });

  it("フォーカスの前後で 1 行目の位置を変えず、端末が面からはみ出さない", async () => {
    const { before, frame } = await show();
    const top = () => htmlElement(frame.querySelector(".xterm-screen")).getBoundingClientRect().top;
    const unfocused = top();
    before.focus();
    await userEvent.tab();
    await userEvent.keyboard("a");
    expect({
      focused: inTerminal(frame),
      moved: unfocused - top(),
      scrollTop: frame.scrollTop,
      overflow: Math.max(
        0,
        htmlElement(frame.querySelector(".xterm")).getBoundingClientRect().bottom -
          frame.getBoundingClientRect().bottom,
      ),
    }).toStrictEqual({ focused: true, moved: 0, scrollTop: 0, overflow: 0 });
  });
});
