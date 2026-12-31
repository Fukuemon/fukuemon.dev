import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { ActionMenu } from "./ActionMenu";
import * as stories from "./ActionMenu.stories";
import { tokenColor } from "../../test/token-color";
import { htmlElement } from "../../test/present";

const { Closed, Compact, Icon, LinkAndGroups, TextButton, TextButtonInherit, TriggerLarge } =
  composeStories(stories);

describe("ActionMenu", () => {
  it("icon を渡すと、開くボタンに「…」の代わりに出し、ボタンの名前は label になる", () => {
    render(<Icon />);
    const button = screen.getByRole("button", { name: "明るさ: 自動" });
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    expect(button).toContainElement(screen.getByTestId("action-menu-icon"));
  });

  it("開くと最初の項目へフォーカスを移し、上下の矢印のキーで項目の間を回る", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "記録の操作" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(items[2]).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(items[2]).toHaveFocus();
  });

  it("リンクの項目とまとまりの項目も矢印のキーで回り、まとまりは見出しを名前にする", async () => {
    render(<LinkAndGroups />);
    await userEvent.click(screen.getByRole("button", { name: "画面の操作" }));
    const link = screen.getByRole("menuitem", { name: "記事" });
    expect(link).toHaveAttribute("href", "#articles");
    await userEvent.keyboard("{ArrowDown}");
    expect(link).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    const group = screen.getByRole("group", { name: "明るさ" });
    expect(group).toContainElement(screen.getByRole("menuitemradio", { name: "自動" }));
    expect(screen.getByRole("menuitemradio", { name: "自動" })).toHaveFocus();
    expect(getComputedStyle(group).borderTopWidth).toBe("1px");
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("menuitem", { name: "初期の状態に戻す" })).toHaveFocus();
  });

  it.each(["{Enter}", " "])(
    "リンクの項目は %s で移り、メニューを閉じてボタンへフォーカスを戻す",
    async (key) => {
      window.location.hash = "";
      render(<LinkAndGroups />);
      const button = screen.getByRole("button", { name: "画面の操作" });
      await userEvent.click(button);
      await userEvent.keyboard("{ArrowDown}");
      await userEvent.keyboard(key);
      await expect.poll(() => window.location.hash).toBe("#articles");
      await expect.poll(() => screen.queryByRole("menu")).toBeNull();
      expect(button).toHaveFocus();
    },
  );

  it("Esc のキーで閉じ、開くボタンにフォーカスを戻す", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "記録の操作" });
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("項目を Enter で選ぶと onSelect を呼んで閉じる。メニューの外を押しても閉じる", async () => {
    const onSelect = fn();
    render(<Closed items={[{ id: "copy", label: "コピーする", onSelect }]} />);
    const button = screen.getByRole("button", { name: "記録の操作" });
    await userEvent.click(button);
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.click(button);
    await userEvent.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("開くボタンと項目は 44 px 以上の大きさで押せる", async () => {
    render(<Closed />);
    const button = screen.getByRole("button", { name: "記録の操作" });
    const rect = button.getBoundingClientRect();
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.height).toBeGreaterThanOrEqual(44);
    await userEvent.click(button);
    for (const item of screen.getAllByRole("menuitem")) {
      expect(item.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  });

  it("density を compact にすると、ボタンと項目を 28 px、項目の文字を 13 px にする（apps/playground/adr/dense-text-and-targets.md）", async () => {
    render(<Compact />);
    const button = screen.getByRole("button");
    expect(button.getBoundingClientRect().height).toBe(28);
    await userEvent.click(button);
    for (const item of screen.getAllByRole("menuitem")) {
      expect(item.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
      expect(getComputedStyle(item).fontSize).toBe("13px");
    }
  });

  it("triggerSize を large にすると、compact でも開くボタンを 44×44px にし、項目は 28 px のままにする", async () => {
    render(<TriggerLarge />);
    const button = screen.getByRole("button");
    const { width, height } = button.getBoundingClientRect();
    expect({ width, height }).toStrictEqual({ width: 44, height: 44 });
    await userEvent.click(button);
    expect(screen.getAllByRole("menuitem")[0]?.getBoundingClientRect().height).toBe(28);
  });

  it("triggerFont を inherit にすると、文字の開くボタンが周りの字の大きさと行の高さを引き継ぐ", () => {
    render(<TextButtonInherit />);
    const button = screen.getByRole("button");
    const around = button.parentElement?.parentElement;
    if (!around) throw new Error("周りの要素が無い");
    const typeOf = (element: Element) => {
      const { fontSize, lineHeight } = getComputedStyle(element);
      return { fontSize, lineHeight };
    };
    expect(typeOf(button)).toStrictEqual(typeOf(around));
    expect(button.getBoundingClientRect().height).toBe(44);
  });

  it.each([
    ["light", "default"],
    ["dark", "default"],
    ["light", "compact"],
    ["dark", "compact"],
  ] as const)(
    "%s の %s で項目に hover すると、背景がメニューの面と違う surface-raised-subtle の色になる",
    async (theme, density) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        render(
          <>
            <Closed density={density} />
          </>,
        );
        const expected = tokenColor("surface-raised-subtle");
        await userEvent.click(screen.getByRole("button", { name: "記録の操作" }));
        const surface = getComputedStyle(screen.getByRole("menu")).backgroundColor;
        const item = htmlElement(screen.getAllByRole("menuitem")[1]);
        await userEvent.hover(item);
        await expect
          .poll(() => {
            const hovered = getComputedStyle(item).backgroundColor;
            return { isToken: hovered === expected, differsFromSurface: hovered !== surface };
          })
          .toStrictEqual({ isToken: true, differsFromSurface: true });
      } finally {
        delete document.documentElement.dataset["theme"];
      }
    },
  );
  it.each([
    ["フォーカスのある項目が消えると、閉じて開くボタンへ戻す", ["paste"], false],
    ["ほかの項目が消えても、開いたままにする", ["copy"], true],
    ["同じ項目で並びだけが変わっても、開いたままにする", ["paste", "copy"], true],
  ])("開いている間に%s", async (_, nextIds, stays) => {
    const items = (ids: string[]) => ids.map((id) => ({ id, label: id, onSelect: fn() }));
    const { rerender } = render(<Closed items={items(["copy", "paste"])} />);
    const button = screen.getByRole("button", { name: "記録の操作" });
    await userEvent.click(button);
    rerender(<Closed items={items(nextIds)} />);
    expect({
      open: screen.queryByRole("menu") !== null,
      onButton: document.activeElement === button,
    }).toStrictEqual({ open: stays, onButton: !stays });
  });

  it("buttonText を渡すと、開くボタンの名前は見える文字になる", () => {
    render(<TextButton />);
    expect(screen.getByRole("button", { name: "Node の HTTP サーバー" })).toBeVisible();
  });

  it("buttonText を渡しても、メニューの名前は label になる", async () => {
    render(<TextButton />);
    await userEvent.click(screen.getByRole("button", { name: "Node の HTTP サーバー" }));
    expect(screen.getByRole("menu")).toHaveAccessibleName("サンプルを切り替える");
  });

  it("isChecked を渡した項目は menuitemradio になり、aria-checked が isChecked の値になる", async () => {
    render(<TextButton />);
    await userEvent.click(screen.getByRole("button", { name: "Node の HTTP サーバー" }));
    const checked = screen
      .getAllByRole("menuitemradio")
      .map((item) => [item.textContent, item.getAttribute("aria-checked")]);
    expect(checked).toStrictEqual([
      ["React（Vite）", "false"],
      ["React と Hono", "false"],
      ["Hono", "false"],
      ["Node の HTTP サーバー", "true"],
      ["PostgreSQL", "false"],
    ]);
  });

  it("align を start にすると、メニューの左端をボタンの左端にそろえる", async () => {
    render(<TextButton />);
    const button = screen.getByRole("button", { name: "Node の HTTP サーバー" });
    await userEvent.click(button);
    expect(screen.getByRole("menu").getBoundingClientRect().left).toBe(
      button.getBoundingClientRect().left,
    );
  });

  it("文字のボタンは、幅が足りないと文字を省略し、ボタンを親の幅に収める", () => {
    render(
      <div style={{ display: "flex", width: "8rem" }}>
        <ActionMenu
          buttonText="Node の HTTP サーバー"
          density="compact"
          items={[]}
          label="サンプルを切り替える"
        />
      </div>,
    );
    const button = screen.getByRole("button", { name: "Node の HTTP サーバー" });
    expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(128);
  });

  it("押せない項目は、Enter で選んでも onSelect を呼ばず、メニューを閉じない", async () => {
    const onSelect = fn();
    render(
      <Closed
        items={[
          { id: "restart", label: "起動し直す", onSelect, isDisabled: true, testId: "restart" },
        ]}
        testId="menu"
      />,
    );
    await userEvent.click(screen.getByTestId("menu"));
    const item = screen.getByTestId("restart");
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeVisible();
  });

  it("mark を渡すと開くボタンと項目に目印を付け、渡さないと付けない", async () => {
    const onSelect = fn();
    const { container, rerender } = render(
      <Closed
        items={[
          {
            id: "a",
            label: "項目 A",
            mark: { "data-element": "項目", "data-kind": "操作", "data-repeat": "item-{id}" },
            onSelect,
            testId: "item-a",
          },
        ]}
        mark={{ "data-element": "メニュー", "data-kind": "操作" }}
        testId="menu"
      />,
    );
    const trigger = screen.getByTestId("menu");
    expect(trigger).toHaveAttribute("data-element", "メニュー");
    expect(trigger).toHaveAttribute("data-kind", "操作");
    await userEvent.click(trigger);
    const item = screen.getByTestId("item-a");
    expect(item).toHaveAttribute("data-element", "項目");
    expect(item).toHaveAttribute("data-kind", "操作");
    expect(item).toHaveAttribute("data-repeat", "item-{id}");

    rerender(<Closed items={[{ id: "a", label: "項目 A", onSelect }]} />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
