import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as stories from "./Toast.stories";

const { Danger, Narrow } = composeStories(stories);

describe("Toast", () => {
  it("題と本文を出し、読み上げは LiveRegion に任せて role を付けない", () => {
    render(<Danger />);
    const toast = screen.getByRole("region", { name: "初期状態に戻せませんでした" });
    expect({
      message: toast.textContent?.includes("もう一度試すか"),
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

  it("閉じるボタンは、マウスで押す端末で 28 px の大きさにする", () => {
    render(<Danger />);
    const rect = screen.getByRole("button", { name: "知らせを閉じる" }).getBoundingClientRect();
    expect([rect.width, rect.height]).toStrictEqual([28, 28]);
  });
});
