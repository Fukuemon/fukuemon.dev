/**
 * 触る端末（pointer: coarse）で、コードを動かす画面の押せる要素が全て 44×44 CSS px 以上であることを確かめる（apps/playground/adr/dense-text-and-targets.md）。
 */
import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import * as actionMenu from "../base/ActionMenu/ActionMenu.stories";
import * as button from "../base/Button/Button.stories";
import * as disclosure from "../base/Disclosure/Disclosure.stories";
import * as helpButton from "../base/HelpButton/HelpButton.stories";
import * as iconButton from "../base/IconButton/IconButton.stories";
import * as select from "../base/Select/Select.stories";
import * as splitPane from "../base/SplitPane/SplitPane.stories";
import * as tabs from "../base/Tabs/Tabs.stories";
import * as textField from "../base/TextField/TextField.stories";
import * as toast from "../base/Toast/Toast.stories";
import * as treeView from "../base/TreeView/TreeView.stories";
import * as anchoredStatusBadge from "../case/AnchoredStatusBadge/AnchoredStatusBadge.stories";
import * as consoleEntryList from "../case/ConsoleEntryList/ConsoleEntryList.stories";
import * as editorFrame from "../case/EditorFrame/EditorFrame.stories";
import * as fileTree from "../case/FileTree/FileTree.stories";
import * as httpExchangeList from "../case/HttpExchangeList/HttpExchangeList.stories";
import * as noticeCountButton from "../case/NoticeCountButton/NoticeCountButton.stories";
import * as noticePanel from "../case/NoticePanel/NoticePanel.stories";
import * as previewFrame from "../case/PreviewFrame/PreviewFrame.stories";
import { present } from "./present";

const TARGETS =
  "button, a[href], input, select, summary, [role=tab], [role=treeitem], [role=menuitem], [role=menuitemradio], [role=separator][tabindex]";

/** 押せる要素の中心から上下左右に 21px 離れた点を押したときに、その要素に当たるか。Chromium は点の座標を整数に丸めて当てるので、44px の端から 1px 内側を押す。見た目の外に広げた押せる領域も数える。 */
const hitsAround = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const reach = 21;
  return [
    [x - reach, y],
    [x + reach, y],
    [x, y - reach],
    [x, y + reach],
  ].every(([px, py]) => {
    const hit = document.elementFromPoint(present(px), present(py));
    return hit !== null && element.contains(hit);
  });
};

/** 見えている押せる要素の数と、そのうち 44×44 px を押せないものの名前と見た目の大きさを返す。 */
const measureTargets = (root: ParentNode) => {
  const visible = [...root.querySelectorAll(TARGETS)].filter((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 || height > 0;
  });
  const small = visible.flatMap((element) => {
    if (hitsAround(element)) return [];
    const { width, height } = element.getBoundingClientRect();
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
    return [`${element.tagName.toLowerCase()} ${name} ${Math.round(width)}x${Math.round(height)}`];
  });
  return { hasTargets: visible.length > 0, small };
};

/** 見た目の高さが 32 px でない要素の名前と見た目の大きさを返す。 */
const notVisual32 = (elements: Element[]) =>
  elements.flatMap((element) => {
    const { width, height } = element.getBoundingClientRect();
    if (height === 32) return [];
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
    return [`${name} ${Math.round(width)}x${Math.round(height)}`];
  });

const cases: [string, ComponentType][] = [
  ["Button の XS", composeStories(button).ExtraSmall],
  ["IconButton の compact", composeStories(iconButton).Compact],
  ["TreeView の compact", composeStories(treeView).Compact],
  ["TreeView の body-compact", composeStories(treeView).CompactBody],
  ["Disclosure の compact", composeStories(disclosure).Compact],
  ["TextField の compact", composeStories(textField).Compact],
  ["Select の compact", composeStories(select).Compact],
  ["ActionMenu の compact", composeStories(actionMenu).Compact],
  ["ActionMenu の文字のボタンの compact", composeStories(actionMenu).TextButtonCompact],
  ["HelpButton の compact", composeStories(helpButton).Compact],
  ["Tabs の compact", composeStories(tabs).Compact],
  ["Toast の閉じるボタン", composeStories(toast).Danger],
  ["NoticeCountButton の 1 件", composeStories(noticeCountButton).Single],
  ["NoticeCountButton の 5 件", composeStories(noticeCountButton).Five],
  ["NoticePanel の 5 件", composeStories(noticePanel).FiveItems],
  ["AnchoredStatusBadge のバッジ", composeStories(anchoredStatusBadge).Danger],
  ["ConsoleEntryList", composeStories(consoleEntryList).Default],
  ["HttpExchangeList", composeStories(httpExchangeList).Default],
  ["FileTree", composeStories(fileTree).Default],
  ["EditorFrame", composeStories(editorFrame).Closable],
  ["PreviewFrame", composeStories(previewFrame).Default],
  ["SplitPane の左右の仕切り", composeStories(splitPane).Horizontal],
  ["SplitPane の上下の仕切り", composeStories(splitPane).Vertical],
];

describe("触る端末の押せる領域", () => {
  it("この project は pointer: coarse で描く", () => {
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
  });

  it.each(cases)("%s の押せる要素は 44×44 px 以上で押せる", (_, Story) => {
    const { container } = render(
      <div style={{ padding: "1rem" }}>
        <Story />
      </div>,
    );
    expect(measureTargets(container)).toStrictEqual({ hasTargets: true, small: [] });
  });

  it("ボタン、アイコンボタン、タブの閉じるボタンは、見た目の高さを 32 px にする", () => {
    const visuals: [ComponentType, string][] = [
      [composeStories(button).ExtraSmall, "button"],
      [composeStories(iconButton).Compact, "button"],
      [composeStories(actionMenu).Compact, "button"],
      [composeStories(helpButton).Compact, "button"],
      [composeStories(anchoredStatusBadge).Danger, "button"],
      [composeStories(tabs).Compact, "button[aria-label$='を閉じる']"],
    ];
    const larger = visuals.flatMap(([Story, selector]) => {
      const { container, unmount } = render(<Story />);
      const found = notVisual32([...container.querySelectorAll(selector)]);
      const hasTargets = container.querySelector(selector) !== null;
      unmount();
      return hasTargets ? found : [`${selector} が無い`];
    });
    expect(larger).toStrictEqual([]);
  });

  it("ActionMenu の compact の項目は 44 px の高さで押せる", async () => {
    const { Compact } = composeStories(actionMenu);
    render(<Compact />);
    await userEvent.click(screen.getByRole("button"));
    expect(measureTargets(screen.getByRole("menu"))).toStrictEqual({ hasTargets: true, small: [] });
  });

  it("AnchoredStatusBadge の 1 文字のバッジと、詳細の閉じるボタンは 44×44 px 以上で押せる", async () => {
    const { Danger } = composeStories(anchoredStatusBadge);
    render(
      <div style={{ padding: "1rem" }}>
        <Danger label="!" />
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "!" }));
    expect(measureTargets(document.body)).toStrictEqual({ hasTargets: true, small: [] });
  });

  it("FileTree の名前の欄は 44 px の高さで押せ、行の高さは 44 px のままにする", async () => {
    const { Default } = composeStories(fileTree);
    render(<Default />);
    screen.getByRole("treeitem", { name: "server.js" }).focus();
    await userEvent.keyboard("{F2}");
    const input = screen.getByRole("textbox");
    expect(input.getBoundingClientRect().height).toBe(44);
    expect(input.closest("[role=treeitem]")?.getBoundingClientRect().height).toBe(44);
  });

  it("ペインの操作の行は 44 px の高さにする", () => {
    const { Default } = composeStories(fileTree);
    render(<Default />);
    const row = present(screen.getByRole("button", { name: "新しいファイル" }).parentElement);
    expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });
});
