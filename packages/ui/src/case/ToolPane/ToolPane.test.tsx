import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { tokenColor } from "../../test/token-color";
import { ToolPane } from "./ToolPane";
import { present } from "../../test/present";

describe("ToolPane", () => {
  it("bodyTestId を中身の領域に付け、空の知らせもその中に出す", () => {
    render(
      <ToolPane
        bodyTestId="body"
        state={{ kind: "empty", message: "まだありません。" }}
        title="領域"
        toolbar={<p>帯</p>}
      >
        中身
      </ToolPane>,
    );
    expect(screen.getByTestId("body")).toHaveTextContent("まだありません。");
    expect(screen.getByTestId("body")).not.toHaveTextContent("帯");
  });

  it("領域は位置を指定せず、操作を中身の上の行に置く", () => {
    render(
      <div style={{ display: "flex", height: "10rem" }}>
        <ToolPane actions={<button type="button">開く</button>} title="エディタ">
          <p>中身</p>
        </ToolPane>
      </div>,
    );
    const section = screen.getByRole("region", { name: "エディタ" });
    expect(getComputedStyle(section).position).toBe("static");
    expect(
      getComputedStyle(present(screen.getByRole("button", { name: "開く" }).parentElement))
        .minHeight,
    ).toBe("28px");
  });

  it("sidebar の面は、ペインの面の上の薄い面で塗る", () => {
    render(
      <ToolPane surface="sidebar" title="ファイル">
        <p>中身</p>
      </ToolPane>,
    );
    expect(getComputedStyle(screen.getByRole("region", { name: "ファイル" })).backgroundColor).toBe(
      tokenColor("surface-pane-side"),
    );
  });

  it("bodyMark を渡すと中身の領域に目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <ToolPane bodyMark={{ "data-element": "コンソール" }} bodyTestId="body" title="コンソール">
        <p>中身</p>
      </ToolPane>,
    );
    expect(screen.getByTestId("body")).toHaveAttribute("data-element", "コンソール");

    rerender(
      <ToolPane title="コンソール">
        <p>中身</p>
      </ToolPane>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });

  it.each([false, true])(
    "低い領域のエラーの知らせは、先頭から出し、キーボードで末尾まで送れる（中央寄せ %s）",
    async (isStatusCentered) => {
      render(
        <div style={{ display: "flex", flexDirection: "column", height: "3rem" }}>
          <ToolPane
            isStatusCentered={isStatusCentered}
            state={{ kind: "error", title: "開けません", message: "本文です。" }}
            title="ログ"
          >
            中身
          </ToolPane>
        </div>,
      );
      const notice = screen.getByRole("region", { name: "ログの知らせ" });
      expect(screen.getByRole("alert").getBoundingClientRect().top).toBeGreaterThanOrEqual(
        notice.getBoundingClientRect().top,
      );

      await userEvent.tab();
      expect(notice).toHaveFocus();
      await userEvent.keyboard("{End}");

      await expect
        .poll(() => notice.scrollTop + notice.clientHeight)
        .toBeGreaterThanOrEqual(notice.scrollHeight - 1);
      expect(notice.scrollTop).toBeGreaterThan(0);
    },
  );
});
