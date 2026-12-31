import "../../../playground.css";

import { createOutputLog } from "@fukuemon/node-runtime";
import { cleanup, render } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { htmlElement } from "../../../shared/lib/present.logic";
import { createLogTerminal } from "../session/launch/log-terminal.adapter";
import { LogView } from "./LogView.container";

const theme = { name: "light" as const, type: "light" as const, colors: {}, tokenColors: [] };

afterEach(cleanup);

/** 高さを固定した面にログを出す。output に足した文字が、起動のコマンドの出力の行になる。 */
const show = (wrap: (view: ReactNode, shown: boolean) => ReactNode = (view) => view) => {
  const output = createOutputLog();
  const logTerminal = createLogTerminal(undefined, { now: () => new Date(0).setHours(12, 3, 4) });
  logTerminal.attach(
    {
      id: "server",
      output,
      write: () => undefined,
      resize: () => undefined,
      kill: () => undefined,
      exit: new Promise(() => undefined),
      hasListened: () => false,
      listenedPorts: () => [],
    },
    "node server.js",
  );
  const element = (log: typeof logTerminal.log, shown = true) =>
    wrap(
      <div style={{ blockSize: 200, display: "flex", flexDirection: "column" }}>
        <LogView log={log} theme={theme} />
      </div>,
      shown,
    );
  const { container, rerender } = render(element(logTerminal.log));
  const replace = (log: typeof logTerminal.log) => rerender(element(log));
  const setShown = (shown: boolean) => rerender(element(logTerminal.log, shown));
  const view = htmlElement(container.querySelector('[role="log"]'));
  return { output, view, container, replace, setShown };
};

const print = (output: ReturnType<typeof createOutputLog>, from: number, count: number) =>
  output.append(Array.from({ length: count }, (_, index) => `row ${from + index}\n`).join(""));

const distanceToEnd = (view: HTMLElement) => view.scrollHeight - view.scrollTop - view.clientHeight;

describe("ログのスクロール", () => {
  it("末尾を見ているときは、新しい行に追従する", async () => {
    const { output, view } = show();
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    print(output, 30, 30);
    await expect.poll(() => view.textContent).toContain("row 59");
    expect({ scrolled: view.scrollTop > 0, rest: distanceToEnd(view) < 1 }).toStrictEqual({
      scrolled: true,
      rest: true,
    });
  });

  it("上へ戻って読んでいるときは、行が増えても位置を変えない", async () => {
    const { output, view } = show();
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    view.scrollTop = 40;
    await new Promise((resolve) => view.addEventListener("scroll", resolve, { once: true }));
    print(output, 30, 30);
    await expect.poll(() => view.textContent).toContain("row 59");
    expect(view.scrollTop).toBe(40);
  });

  it("別のログに替わったら、末尾を追う状態に戻す", async () => {
    const { output, view, replace } = show();
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    view.scrollTop = 40;
    await new Promise((resolve) => view.addEventListener("scroll", resolve, { once: true }));
    const next = createLogTerminal();
    const nextOutput = createOutputLog();
    print(nextOutput, 100, 30);
    next.attach(
      {
        id: "next",
        output: nextOutput,
        write: () => undefined,
        resize: () => undefined,
        kill: () => undefined,
        exit: new Promise(() => undefined),
        hasListened: () => false,
        listenedPorts: () => [],
      },
      "node next.js",
    );
    replace(next.log);
    await expect.poll(() => view.textContent).toContain("row 129");
    expect(distanceToEnd(view)).toBeLessThan(1);
  });
});

/** 広い配置の下のパネルは Activity で、狭い配置のペインは hidden 属性で隠す。 */
const inActivity = (view: ReactNode, shown: boolean) => (
  <Activity mode={shown ? "visible" : "hidden"}>{view}</Activity>
);
const inHiddenPane = (view: ReactNode, shown: boolean) => <div hidden={!shown}>{view}</div>;

/** ログが更新の通知をまとめる 1 コマが過ぎるのを待つ。 */
const nextFrames = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

describe("別のタブへ移って戻ったログ", () => {
  it("読み返している途中なら、位置と追わない状態を残す", async () => {
    const { output, view, setShown } = show(inActivity);
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    view.scrollTop = 40;
    await new Promise((resolve) => view.addEventListener("scroll", resolve, { once: true }));
    setShown(false);
    setShown(true);
    await expect.poll(() => view.scrollTop).toBe(40);
    print(output, 30, 30);
    await expect.poll(() => view.textContent).toContain("row 59");
    expect(view.scrollTop).toBe(40);
  });

  it.each([
    ["Activity", inActivity],
    ["hidden 属性", inHiddenPane],
  ])("%s で隠した後にスクロールの通知が届いても、読み返しの位置を残す", async (_, wrap) => {
    const { output, view, setShown } = show(wrap);
    const scrolled = () =>
      new Promise((resolve) => view.addEventListener("scroll", resolve, { once: true }));
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    view.scrollTop = 40;
    await scrolled();
    // constraint: ブラウザは、位置を動かして戻しても通知を送る。送る前の状態で隠すと、隠した後に届く
    view.scrollTop = 80;
    view.scrollTop = 40;
    const late = scrolled();
    setShown(false);
    await late;
    print(output, 30, 30);
    await nextFrames();
    setShown(true);
    await expect.poll(() => view.textContent).toContain("row 59");
    await expect.poll(() => view.scrollTop).toBe(40);
    print(output, 60, 30);
    await expect.poll(() => view.textContent).toContain("row 89");
    expect(view.scrollTop).toBe(40);
  });

  it.each([
    ["Activity", inActivity],
    ["hidden 属性", inHiddenPane],
  ])("末尾を見ていたなら、%s で隠した間に増えた行の末尾を出す", async (_, wrap) => {
    const { output, view, setShown } = show(wrap);
    print(output, 0, 30);
    await expect.poll(() => view.textContent).toContain("row 29");
    setShown(false);
    print(output, 30, 30);
    await nextFrames();
    setShown(true);
    await expect.poll(() => view.textContent).toContain("row 59");
    await expect.poll(() => distanceToEnd(view)).toBeLessThan(1);
    print(output, 60, 30);
    await expect.poll(() => view.textContent).toContain("row 89");
    await expect.poll(() => distanceToEnd(view)).toBeLessThan(1);
  });
});

describe("ログのコピー", () => {
  it("複数の行を選んでコピーすると、時刻と印を除いた本文が 1 行ずつになる", async () => {
    const { output, view, container } = show();
    output.append("first\nsecond\n");
    await expect.poll(() => view.textContent).toContain("second");
    const target = container.appendChild(document.createElement("textarea"));
    getSelection()?.selectAllChildren(view);
    await userEvent.copy();
    target.focus();
    await userEvent.paste();
    expect(target.value.trimEnd()).toBe("node server.js\nfirst\nsecond");
  });
});
