import { composeStories } from "@storybook/react-vite";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { FileDrawer } from "./FileDrawer";
import * as stories from "./FileDrawer.stories";
import { tokenColor } from "../../test/token-color";

const { Closed } = composeStories(stories);

describe("FileDrawer", () => {
  it("testIds を、ドロワーと閉じるボタンに付ける", () => {
    render(
      <FileDrawer
        isOpen
        onClose={() => undefined}
        testIds={{ drawer: "drawer", close: "close" }}
        title="ファイル"
      >
        中身
      </FileDrawer>,
    );
    expect(screen.getByTestId("drawer")).toBe(screen.getByRole("dialog", { name: "ファイル" }));
    expect(screen.getByTestId("close")).toBe(screen.getByRole("button", { name: "閉じる" }));
  });

  it("ドロワーの題は 600 の明朝で描く", () => {
    render(
      <FileDrawer isOpen onClose={() => undefined} title="コードの実行環境">
        中身
      </FileDrawer>,
    );
    const style = getComputedStyle(screen.getByRole("heading", { name: "コードの実行環境" }));
    expect(style.fontFamily).toContain("Zen Old Mincho");
    expect(style.fontWeight).toBe("600");
  });

  it("開くと initialFocus の要素にフォーカスを移し、Esc のキーで閉じて、開いたボタンにフォーカスを戻す", async () => {
    render(<Closed />);
    const opener = screen.getByRole("button", { name: "ファイルを開く" });
    await userEvent.click(opener);
    const drawer = screen.getByRole("dialog", { name: "Node の実行環境" });
    await waitFor(() => expect(drawer).toBeVisible());
    expect(getComputedStyle(drawer).animationName).toBe("fd-fade-in");
    expect(screen.getByRole("button", { name: "package.json" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("画面の左端から重ね、閉じるボタンを 44×44 px で押せる", async () => {
    render(<Closed />);
    await userEvent.click(screen.getByRole("button", { name: "ファイルを開く" }));
    const drawer = screen.getByRole("dialog");
    await waitFor(() => expect(drawer).toBeVisible());
    expect(drawer.getBoundingClientRect().left).toBe(0);
    const close = screen.getByRole("button", { name: "閉じる" });
    expect(close.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(close.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(close);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("外の面を押すと閉じる", async () => {
    render(<Closed />);
    await userEvent.click(screen.getByRole("button", { name: "ファイルを開く" }));
    const drawer = screen.getByRole("dialog");
    await waitFor(() => expect(drawer).toBeVisible());
    const box = drawer.getBoundingClientRect();
    await userEvent.click(drawer, { position: { x: box.width + 20, y: 100 } });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["light", "dark"])(
    "%s で閉じるボタンに hover すると、背景がドロワーの面と違う surface-raised-subtle の色になる",
    async (theme) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        render(
          <>
            <Closed />
          </>,
        );
        const expected = tokenColor("surface-raised-subtle");
        await userEvent.click(screen.getByRole("button", { name: "ファイルを開く" }));
        const drawer = screen.getByRole("dialog");
        await waitFor(() => expect(drawer).toBeVisible());
        const surface = getComputedStyle(drawer).backgroundColor;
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

  it("marks を渡すとドロワーと閉じるボタンに目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <FileDrawer
        isOpen
        marks={{
          drawer: { "data-element": "ファイルの一覧のドロワー" },
          close: { "data-element": "ドロワーを閉じるボタン", "data-kind": "操作" },
        }}
        onClose={() => undefined}
        testIds={{ drawer: "drawer", close: "close" }}
        title="ファイル"
      >
        中身
      </FileDrawer>,
    );
    expect(screen.getByTestId("drawer")).toHaveAttribute(
      "data-element",
      "ファイルの一覧のドロワー",
    );
    expect(screen.getByTestId("close")).toHaveAttribute("data-element", "ドロワーを閉じるボタン");
    expect(screen.getByTestId("close")).toHaveAttribute("data-kind", "操作");

    rerender(
      <FileDrawer isOpen onClose={() => undefined} title="ファイル">
        中身
      </FileDrawer>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
