import { composeStories } from "@storybook/react-vite";
import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";

import { FileTree } from "../FileTree/FileTree";
import { FileDrawer } from "./FileDrawer";
import * as stories from "./FileDrawer.stories";
import { tokenColor } from "../../test/token-color";

const { Closed } = composeStories(stories);

const LONG_NAME = "VeryLongComponentNameForNarrowScreens.container.test.tsx";

/** 欄と誤りの文は入るが、両方を含む行は一覧の見える範囲より高くなる面の高さ。 */
const LOW_DRAWER_HEIGHT = 130;

/** 要素を囲む、縦に送れる一覧。 */
const scrollerOf = (element: HTMLElement): HTMLElement => {
  const parent = element.parentElement;
  if (!parent) throw new Error("送れる一覧が無い");
  return getComputedStyle(parent).overflowY === "auto" ? parent : scrollerOf(parent);
};

const renderTree = () =>
  render(
    <FileDrawer description="ファイルを選びます" isOpen onClose={() => undefined} title="ファイル">
      <FileTree
        items={[
          ...Array.from({ length: 20 }, (_, index) => ({ id: `${index}`, label: `${index}.ts` })),
          { id: "long", label: LONG_NAME },
        ]}
        onRename={(id) => ({ id })}
        onSelect={() => undefined}
      />
    </FileDrawer>,
  );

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

  it("中の木は、長い名前を 1 行で省略し、印と名前の間を 6px 空ける", () => {
    renderTree();
    const name = screen.getByText(LONG_NAME);
    const row = screen.getByRole("treeitem", { name: LONG_NAME });
    expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
    expect(name.getBoundingClientRect().height).toBeLessThan(24);
    expect(getComputedStyle(row).columnGap).toBe("6px");
  });

  it("中の木の名前の欄は、幅を 14rem までにする", async () => {
    renderTree();
    screen.getByRole("treeitem", { name: "0.ts" }).focus();
    await userEvent.keyboard("{F2}");
    const input = screen.getByRole("textbox", { name: "新しい名前" });
    expect(input.getBoundingClientRect().width).toBe(224);
  });

  it("覆う高さの変数の分だけ面を低くし、名前の欄の行を見える位置へ送る", async () => {
    renderTree();
    const row = screen.getByRole("treeitem", { name: LONG_NAME });
    row.focus();
    await userEvent.keyboard("{F2}");
    const input = screen.getByRole("textbox", { name: "新しい名前" });
    const drawer = screen.getByRole("dialog");
    const full = drawer.getBoundingClientRect().height;
    const covered = Math.round(full / 2);
    drawer.style.setProperty("--app-drawer-covered", `${covered}px`);
    expect(drawer.getBoundingClientRect().height).toBeCloseTo(full - covered, 0);
    await waitFor(() =>
      expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        drawer.getBoundingClientRect().bottom,
      ),
    );
    expect(input).toHaveFocus();
  });

  it("名前の誤りの文が出ると、欄の行を見える位置へ送る", async () => {
    render(
      <FileDrawer isOpen onClose={() => undefined} title="ファイル">
        <FileTree
          items={Array.from({ length: 21 }, (_, index) => ({
            id: `${index}`,
            label: `${index}.ts`,
          }))}
          onRename={() => ({ error: "この場所に既にあります" })}
          onSelect={() => undefined}
        />
      </FileDrawer>,
    );
    const drawer = screen.getByRole("dialog");
    drawer.style.setProperty(
      "--app-drawer-covered",
      `${Math.round(drawer.getBoundingClientRect().height / 2)}px`,
    );
    screen.getByRole("treeitem", { name: "20.ts" }).focus();
    await userEvent.keyboard("{F2}");
    await userEvent.keyboard("x{Enter}");
    const message = screen.getByText("この場所に既にあります");
    await waitFor(() =>
      expect(message.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        drawer.getBoundingClientRect().bottom,
      ),
    );
    expect(screen.getByRole("textbox", { name: "新しい名前" })).toHaveFocus();
  });

  it("欄の行が一覧の見える範囲より高いときは、誤りの文を見える位置へ送る", async () => {
    render(
      <FileDrawer isOpen onClose={() => undefined} title="ファイル">
        <FileTree
          items={Array.from({ length: 21 }, (_, index) => ({
            id: `${index}`,
            label: `${index}.ts`,
          }))}
          onRename={() => ({ error: "この場所に既にあります" })}
          onSelect={() => undefined}
        />
      </FileDrawer>,
    );
    const drawer = screen.getByRole("dialog");
    drawer.style.setProperty(
      "--app-drawer-covered",
      `${Math.round(drawer.getBoundingClientRect().height - LOW_DRAWER_HEIGHT)}px`,
    );
    screen.getByRole("treeitem", { name: "20.ts" }).focus();
    await userEvent.keyboard("{F2}");
    await userEvent.keyboard("x{Enter}");
    const message = screen.getByText("この場所に既にあります");
    const textbox = screen.getByRole("textbox", { name: "新しい名前" });
    const view = scrollerOf(textbox);
    await waitFor(() =>
      expect(message.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        view.getBoundingClientRect().bottom,
      ),
    );
    const { top } = view.getBoundingClientRect();
    expect(message.getBoundingClientRect().top).toBeGreaterThanOrEqual(top);
    expect(textbox.getBoundingClientRect().top).toBeGreaterThanOrEqual(top);
    expect(textbox).toHaveFocus();
  });

  it("引き出しから開いた移す先の木は、長い名前を省略せず、印と名前の間を 4px にする", async () => {
    render(
      <FileDrawer isOpen onClose={() => undefined} title="ファイル">
        <FileTree
          items={[
            { id: "long", label: LONG_NAME, children: [] },
            { id: "a.ts", label: "a.ts" },
          ]}
          onMove={(id) => ({ id })}
          onSelect={() => undefined}
          selectedId="a.ts"
        />
      </FileDrawer>,
    );
    await userEvent.click(screen.getByRole("button", { name: "a.ts の操作" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "移動" }));
    const dialog = within(screen.getByRole("dialog", { name: "a.ts を移す" }));
    const name = dialog.getByText(LONG_NAME);
    expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
    expect(getComputedStyle(name).overflow).toBe("visible");
    expect(getComputedStyle(name).whiteSpace).toBe("normal");
    expect(name.getBoundingClientRect().height).toBeGreaterThan(24);
    expect(getComputedStyle(dialog.getByRole("treeitem", { name: LONG_NAME })).columnGap).toBe(
      "4px",
    );
  });

  it("高さ 32rem 未満の画面では、題の下の補足を出さない", async () => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(667, 375);
    try {
      renderTree();
      expect(getComputedStyle(screen.getByText("ファイルを選びます")).display).toBe("none");
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  });
});
