import { composeStories } from "@storybook/react-vite";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { AnchoredStatusBadge } from "./AnchoredStatusBadge";
import * as stories from "./AnchoredStatusBadge.stories";
import { htmlElement } from "../../test/present";

const { AtLeftEdge, AtRightEdge, Danger } = composeStories(stories);

const DETAIL = "npm run dev が終了コード 1 で終わりました。端末の出力を確かめてください。";

const badge = () => screen.getByRole("button", { name: "起動に失敗" });
const panel = () => screen.queryByRole("region", { name: "起動のコマンドが失敗しました" });

describe("AnchoredStatusBadge", () => {
  it("状態を出しても詳細を自分では開かない", () => {
    render(<Danger />);
    expect({ expanded: badge().getAttribute("aria-expanded"), panel: panel() }).toStrictEqual({
      expanded: "false",
      panel: null,
    });
  });

  it("押すと、押したバッジの下に詳細を開き、バッジと詳細を結ぶ", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    const opened = htmlElement(panel());
    const badgeRect = badge().getBoundingClientRect();
    const panelRect = opened.getBoundingClientRect();
    expect({
      expanded: badge().getAttribute("aria-expanded"),
      controls: badge().getAttribute("aria-controls") === opened.id,
      text: opened.textContent?.includes(DETAIL),
      below: panelRect.top >= badgeRect.bottom,
      alignedEnd: Math.round(panelRect.right) === Math.round(badgeRect.right),
    }).toStrictEqual({
      expanded: "true",
      controls: true,
      text: true,
      below: true,
      alignedEnd: true,
    });
  });

  it("Escape キーで閉じ、フォーカスをバッジへ戻す", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "詳細を閉じる" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect({ panel: panel(), focused: document.activeElement === badge() }).toStrictEqual({
      panel: null,
      focused: true,
    });
  });

  it("詳細の閉じるボタンで閉じ、フォーカスをバッジへ戻す", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    await userEvent.click(screen.getByRole("button", { name: "詳細を閉じる" }));
    expect({ panel: panel(), focused: document.activeElement === badge() }).toStrictEqual({
      panel: null,
      focused: true,
    });
  });

  it("詳細の中を押した後も、Escape キーで閉じ、フォーカスをバッジへ戻す", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    await userEvent.click(screen.getByText(DETAIL));
    await userEvent.keyboard("{Escape}");
    expect({ panel: panel(), focused: document.activeElement === badge() }).toStrictEqual({
      panel: null,
      focused: true,
    });
  });

  it("文字を変換している間の Escape キーでは閉じない", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    fireEvent.keyDown(badge(), { key: "Escape", isComposing: true });
    expect(panel()).not.toBeNull();
  });

  it("詳細の外を押すか、フォーカスが外へ出ると閉じる", async () => {
    render(
      <div>
        <p>外</p>
        <Danger />
        <button type="button">次</button>
      </div>,
    );
    await userEvent.click(badge());
    await userEvent.click(screen.getByText("外"));
    expect(panel()).toBeNull();
    await userEvent.click(badge());
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "次" })).toHaveFocus();
    expect(panel()).toBeNull();
  });

  it("押したボタンにフォーカスが移らないブラウザ（WebKit）でも、詳細を押した後にバッジを押すと閉じる", async () => {
    render(<Danger />);
    await userEvent.click(badge());
    const opened = htmlElement(panel());
    await userEvent.click(screen.getByText(DETAIL));
    fireEvent.pointerDown(badge());
    act(() => opened.blur());
    expect(panel()).toBeNull();
    fireEvent.click(badge(), { detail: 1 });
    expect(panel()).toBeNull();
  });

  it.each([414, 320])(
    "%i px の幅で、詳細が表示の領域の左からはみ出すときは、左の 8px の内側まで寄せる",
    async (width) => {
      await page.viewport(width, 800);
      render(<AtLeftEdge />);
      await userEvent.click(badge());
      const rect = htmlElement(panel()).getBoundingClientRect();
      expect({
        left: Math.round(rect.left),
        inside: rect.right <= document.documentElement.clientWidth - 8,
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }).toStrictEqual({ left: 8, inside: true, pageOverflow: false });
    },
  );

  it("詳細が表示の領域の右からはみ出すときは、右の 8px の内側まで寄せる", async () => {
    await page.viewport(414, 800);
    render(<AtRightEdge />);
    await userEvent.click(badge());
    const rect = htmlElement(panel()).getBoundingClientRect();
    const clientWidth = document.documentElement.clientWidth;
    expect({
      right: Math.round(clientWidth - rect.right),
      leftOfBadge: rect.left < badge().getBoundingClientRect().left,
      pageOverflow: document.documentElement.scrollWidth > clientWidth,
    }).toStrictEqual({ right: 8, leftOfBadge: true, pageOverflow: false });
  });

  it("開いている間に画面の幅が変わると、寄せる量を測り直す", async () => {
    await page.viewport(1280, 800);
    render(
      <div style={{ paddingLeft: "20rem" }}>
        <AnchoredStatusBadge
          align="start"
          label="起動に失敗"
          title="起動のコマンドが失敗しました"
          tone="danger"
        >
          {DETAIL}
        </AnchoredStatusBadge>
      </div>,
    );
    await userEvent.click(badge());
    const wide = htmlElement(panel()).style.translate;
    await page.viewport(414, 800);
    await expect
      .poll(() =>
        Math.round(
          document.documentElement.clientWidth - htmlElement(panel()).getBoundingClientRect().right,
        ),
      )
      .toBe(8);
    await page.viewport(1280, 800);
    await expect.poll(() => htmlElement(panel()).style.translate).toBe(wide);
    expect(wide).toBe("");
  });

  it("バッジは、マウスで押す端末で、帯のボタンと同じ 28 px の高さにする", () => {
    render(<Danger />);
    expect(badge().getBoundingClientRect().height).toBe(28);
  });
});
