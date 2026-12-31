import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./HelpButton.stories";

const { Closed, Compact, Above } = composeStories(stories);

const text = "Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。";

describe("HelpButton", () => {
  it("閉じているときは説明を出さず、押すと説明を開き、もう一度押すと閉じる", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(text)).toBeNull();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByText(text);
    expect(button).toHaveAttribute("aria-controls", panel.id);
    await userEvent.click(button);
    expect(screen.queryByText(text)).toBeNull();
  });

  it("押したボタンにフォーカスが移らないブラウザ（WebKit）でも、説明を押した後にボタンを押すと閉じる", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    const panel = screen.getByText(text);
    await userEvent.click(panel);
    // WebKit の順: 押下、フォーカスが body へ移る、click
    fireEvent.pointerDown(button);
    act(() => panel.blur());
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(button, { detail: 1 });
    expect(screen.queryByText(text)).toBeNull();
  });

  it("click にならなかった押下の後も、キーボードで開ける", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    fireEvent.pointerDown(button);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(text)).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("フォーカスがボタンにあるときは、Escape キーで閉じ、フォーカスをボタンに残す", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    expect(button).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(text)).toBeNull();
    expect(button).toHaveFocus();
  });

  it("文字を変換している間の Escape キーでは閉じない", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    fireEvent.keyDown(button, { key: "Escape", isComposing: true });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("Tab キーでフォーカスが外へ出ると閉じる", async () => {
    render(
      <div>
        <Closed />
        <button type="button">エディタ</button>
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "エディタの操作のヘルプ" }));
    await userEvent.tab();
    const editor = screen.getByRole("button", { name: "エディタ" });
    expect(editor).toHaveFocus();
    expect(screen.queryByText(text)).toBeNull();
  });

  it("説明の中を送れるときは、Tab キーで説明へ移って矢印キーで送り、もう一度 Tab キーを押すと閉じる", async () => {
    render(
      <div>
        <Closed>
          {Array.from({ length: 200 }, (_, index) => (
            <p key={index}>{index} 行目</p>
          ))}
        </Closed>
        <button type="button">エディタ</button>
      </div>,
    );
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
    if (!panel) throw new Error("説明が出ていない");
    expect(panel.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    await userEvent.tab();
    expect(panel).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => panel.scrollTop).toBeGreaterThan(0);
    await userEvent.tab();
    expect(panel).not.toBeInTheDocument();
  });

  it("説明の外を押すと閉じ、説明の中を押しても閉じない", async () => {
    render(
      <div>
        <p>外</p>
        <Closed />
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "エディタの操作のヘルプ" }));
    await userEvent.click(screen.getByText(text));
    expect(screen.getByText(text)).toBeInTheDocument();
    await userEvent.click(screen.getByText("外"));
    expect(screen.queryByText(text)).toBeNull();
  });

  it("説明の中を押した後も、Escape キーで閉じ、フォーカスをボタンに戻す", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    await userEvent.click(screen.getByText(text));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(text)).toBeNull();
    expect(button).toHaveFocus();
  });

  it("compact のボタンは、マウスで押す端末で 28 px の大きさにする（apps/playground/adr/dense-text-and-targets.md の 24 px 以上）", () => {
    render(<Compact />);
    const rect = screen
      .getByRole("button", { name: "エディタの操作のヘルプ" })
      .getBoundingClientRect();
    expect([rect.width, rect.height]).toStrictEqual([28, 28]);
  });

  it.each([
    ["渡さないとき", Closed, "下"],
    ["placement が top のとき", Above, "上"],
  ])("%sは、説明をボタンの%sに開く", async (_name, Story, side) => {
    render(<Story />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    const buttonRect = button.getBoundingClientRect();
    const panelRect = screen.getByText(text).getBoundingClientRect();
    if (side === "上") expect(panelRect.bottom).toBeLessThanOrEqual(buttonRect.top);
    else expect(panelRect.top).toBeGreaterThanOrEqual(buttonRect.bottom);
  });

  it.each([
    [2, 0],
    [2, 30],
    [1, 0],
    [1, 30],
  ])("拡大率 %i で余りが %ipx のときは、拡大中だけ高さの上限を付けない", async (scale, room) => {
    render(<Above />);
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("visualViewport が無い");
    const top = button.getBoundingClientRect().top;
    Object.defineProperties(viewport, {
      scale: { configurable: true, get: () => scale },
      offsetTop: { configurable: true, get: () => top - room },
    });
    try {
      await userEvent.click(button);
      const panel = screen.getByText(text);
      if (scale === 1) expect(panel.style.maxHeight).not.toBe("");
      else expect(panel.style.maxHeight).toBe("");
      expect(panel.style.maxWidth).not.toBe("");
      Object.defineProperty(viewport, "scale", { configurable: true, get: () => 1 });
      viewport.dispatchEvent(new Event("resize"));
      await expect.poll(() => panel.style.maxHeight).not.toBe("");
    } finally {
      for (const name of ["scale", "offsetTop"]) Reflect.deleteProperty(viewport, name);
    }
  });

  it("説明は、後に描く隣の要素より手前に出し、ボタンを含む領域を送ると追従する", async () => {
    render(
      <div data-testid="pane" style={{ height: 120, overflow: "hidden", position: "relative" }}>
        <div style={{ height: 40 }} />
        <div style={{ display: "flex", justifyContent: "flex-end", zIndex: 0 }}>
          <Closed />
        </div>
        <div style={{ height: 400, position: "relative", zIndex: 30 }}>隣</div>
      </div>,
    );
    const button = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
    await userEvent.click(button);
    const panel = screen.getByText(text);
    const gap = () => panel.getBoundingClientRect().top - button.getBoundingClientRect().bottom;
    const rect = panel.getBoundingClientRect();
    expect(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 3)).toBe(panel);
    const before = gap();
    screen.getByTestId("pane").scrollTop = 30;
    await expect.poll(gap).toBeCloseTo(before, 0);
    expect(rect.top - panel.getBoundingClientRect().top).toBeCloseTo(30, 0);
  });

  it("testIds を渡すと、ボタンと開いた説明に data-testid を付ける", async () => {
    render(<Closed testIds={{ button: "help", panel: "help-text" }} />);
    await userEvent.click(screen.getByTestId("help"));
    expect(screen.getByTestId("help-text")).toHaveTextContent(text);
  });

  it("marks を渡すとボタンと開いた説明に目印を付け、渡さないと付けない", async () => {
    const { container, rerender } = render(
      <Closed
        marks={{
          button: { "data-element": "保存の状態のヘルプ", "data-kind": "操作" },
          panel: { "data-element": "保存の状態のヘルプの説明" },
        }}
        testIds={{ button: "help", panel: "help-text" }}
      />,
    );
    await userEvent.click(screen.getByTestId("help"));
    expect(screen.getByTestId("help")).toHaveAttribute("data-element", "保存の状態のヘルプ");
    expect(screen.getByTestId("help")).toHaveAttribute("data-kind", "操作");
    expect(screen.getByTestId("help-text")).toHaveAttribute(
      "data-element",
      "保存の状態のヘルプの説明",
    );

    rerender(<Closed />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
