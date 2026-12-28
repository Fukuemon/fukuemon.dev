import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./Toast.stories";

const { Danger, Narrow, Success, WithAction, WithMessage, WithUndo } = composeStories(stories);

describe("Toast", () => {
  it("題と本文を出し、種類の読み上げ文字を含め、role=alert や role=status を付けない", () => {
    render(<WithMessage />);
    const toast = screen.getByRole("region", { name: "失敗: 保存できませんでした" });
    expect({
      message: toast.textContent?.includes("もう一度試してください"),
      alert: screen.queryByRole("alert"),
      status: screen.queryByRole("status"),
    }).toStrictEqual({ message: true, alert: null, status: null });
  });

  it("閉じるボタンを押すと onClose を呼ぶ", async () => {
    const onClose = fn();
    render(<Danger onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("「取り消す」ボタンを押すと undo.onAction を呼ぶ", async () => {
    const onAction = fn();
    render(<WithUndo undo={{ onAction }} />);
    await userEvent.click(screen.getByRole("button", { name: "取り消す" }));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it("復帰の操作のボタンは 44×44 px 以上で「取り消す」と同じ色にし、押すと action.onAction を呼ぶ", async () => {
    const onAction = fn();
    const undo = render(<WithUndo />);
    const undoColor = getComputedStyle(screen.getByRole("button", { name: "取り消す" })).color;
    undo.unmount();

    render(<WithAction action={{ label: "保存", onAction }} />);
    const button = screen.getByRole("button", { name: "保存" });
    await userEvent.click(button);
    const { width, height } = button.getBoundingClientRect();

    expect(onAction).toHaveBeenCalledOnce();
    expect({
      width: width >= 44,
      height: height >= 44,
      color: getComputedStyle(button).color,
      ring: button.dataset["focusRing"],
    }).toStrictEqual({ width: true, height: true, color: undoColor, ring: "toast" });
  });

  it("タイトルだけなら角丸 24px、本文があれば角丸 18px で、高さは 48px 以上にする", () => {
    const first = render(<Danger />);
    const single = screen.getByRole("region");
    const singleRadius = getComputedStyle(single).borderTopLeftRadius;
    const singleHeight = single.getBoundingClientRect().height;
    first.unmount();

    render(<WithMessage />);
    const multi = screen.getByRole("region");
    const multiRadius = getComputedStyle(multi).borderTopLeftRadius;
    const multiHeight = multi.getBoundingClientRect().height;

    expect({
      singleRadius,
      multiRadius,
      singleTallEnough: singleHeight >= 48,
      multiTallEnough: multiHeight >= 48,
    }).toStrictEqual({
      singleRadius: "24px",
      multiRadius: "18px",
      singleTallEnough: true,
      multiTallEnough: true,
    });
  });

  it("Toast の中のボタン（閉じる・取り消す）は 44×44 px 以上にする", () => {
    const first = render(<Danger />);
    const closeRect = screen
      .getByRole("button", { name: "知らせを閉じる" })
      .getBoundingClientRect();
    first.unmount();

    render(<WithUndo />);
    const undoRect = screen.getByRole("button", { name: "取り消す" }).getBoundingClientRect();

    expect({
      closeWidth: closeRect.width >= 44,
      closeHeight: closeRect.height >= 44,
      undoWidth: undoRect.width >= 44,
      undoHeight: undoRect.height >= 44,
    }).toStrictEqual({
      closeWidth: true,
      closeHeight: true,
      undoWidth: true,
      undoHeight: true,
    });
  });

  it("完了だけの Toast は閉じるボタンを出さない", () => {
    render(<Success />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("320px の幅で、長い題と本文を折り返し、枠の外へはみ出さない", () => {
    render(<Narrow />);
    const toast = screen.getByRole("region");
    const close = screen.getByRole("button", { name: "知らせを閉じる" });
    const box = toast.getBoundingClientRect();
    const button = close.getBoundingClientRect();
    expect({
      overflow: toast.scrollWidth > toast.clientWidth,
      closeInside: button.right <= box.right && button.left >= box.left,
      width: Math.round(box.width) <= 320,
    }).toStrictEqual({ overflow: false, closeInside: true, width: true });
  });
});
