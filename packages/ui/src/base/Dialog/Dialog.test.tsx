import { composeStories } from "@storybook/react-vite";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./Dialog.stories";
import { Dialog } from "./Dialog";
import { tokenColor } from "../../test/token-color";

const { Closed } = composeStories(stories);

describe("Dialog", () => {
  it("開くと題を名前にしたダイアログを出し、Esc のキーで閉じて、開いたボタンにフォーカスを戻す", async () => {
    render(<Closed />);
    const opener = screen.getByRole("button", { name: "記録を消す" });
    await userEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "HTTP の記録を消す" });
    // 開いた直後は濃度が 0 から上がる途中なので、見えるまで待つ
    await waitFor(() => expect(dialog).toBeVisible());
    expect(getComputedStyle(dialog).animationName).toBe("fd-fade-in");
    const stroke = dialog.querySelector("span[aria-hidden]");
    if (!(stroke instanceof HTMLElement)) throw new Error("上端の筆の線が無い");
    expect(getComputedStyle(stroke).animationName).toBe("fd-draw-stroke");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("閉じるボタンで閉じる。閉じるボタンは 44×44 px で押せる", async () => {
    render(<Closed />);
    await userEvent.click(screen.getByRole("button", { name: "記録を消す" }));
    const close = screen.getByRole("button", { name: "閉じる" });
    const rect = close.getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    await userEvent.click(close);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("開いている間は、Tab のキーでダイアログの後ろの要素へフォーカスが移らない", async () => {
    render(<Closed />);
    const opener = screen.getByRole("button", { name: "記録を消す" });
    await userEvent.click(opener);
    const dialog = screen.getByRole("dialog");
    // 最後の要素の次は、ブラウザの画面の外（body）へ出る。showModal の仕様どおりの動きである
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      expect(
        document.activeElement === document.body || dialog.contains(document.activeElement),
      ).toBe(true);
      expect(opener).not.toHaveFocus();
    }
  });

  it.each(["light", "dark"])(
    "%s で閉じるボタンに hover すると、背景がダイアログの面と違う surface-raised-subtle の色になる",
    async (theme) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        render(
          <>
            <Closed />
          </>,
        );
        const expected = tokenColor("surface-raised-subtle");
        await userEvent.click(screen.getByRole("button", { name: "記録を消す" }));
        const surface = getComputedStyle(screen.getByRole("dialog")).backgroundColor;
        const close = screen.getByRole("button", { name: "閉じる" });
        await userEvent.hover(close);
        await expect
          .poll(() => {
            const hovered = getComputedStyle(close).backgroundColor;
            return { isToken: hovered === expected, differsFromSurface: hovered !== surface };
          })
          .toStrictEqual({ isToken: true, differsFromSurface: true });
      } finally {
        delete document.documentElement.dataset["theme"];
      }
    },
  );

  it("mark と partMarks を渡すと data-testid と同じ要素に目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <Dialog
        isOpen
        mark={{ "data-element": "ダイアログ本体" }}
        onClose={() => undefined}
        partMarks={{
          title: { "data-element": "ダイアログ見出し" },
          body: { "data-element": "確認の説明" },
        }}
        partTestIds={{ title: "dialog-title", body: "dialog-body" }}
        testId="dialog-root"
        title="確認"
      >
        本文
      </Dialog>,
    );
    expect(screen.getByTestId("dialog-root")).toHaveAttribute("data-element", "ダイアログ本体");
    expect(screen.getByTestId("dialog-title")).toHaveAttribute("data-element", "ダイアログ見出し");
    expect(screen.getByTestId("dialog-body")).toHaveAttribute("data-element", "確認の説明");

    rerender(
      <Dialog isOpen onClose={() => undefined} title="確認">
        本文
      </Dialog>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
