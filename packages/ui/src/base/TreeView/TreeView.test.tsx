import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { type TreeNode, TreeView } from "./TreeView";
import { dragAndDrop, fireDrag } from "../../test/drag";
import * as stories from "./TreeView.stories";
import { tokenColor } from "../../test/token-color";
import { present } from "../../test/present";

const { Collapsed, Compact, Expanded, WithContent, CompactBody, WithoutSelect } =
  composeStories(stories);

const EDGE_ITEMS = [{ id: "a", label: "a", children: [{ id: "a/b", label: "b" }] }];

const item = (name: string) => screen.getByRole("treeitem", { name });

const isFilled = (element: HTMLElement) =>
  getComputedStyle(element).backgroundColor === tokenColor("primary-surface");
const outlineOf = (element: HTMLElement) => getComputedStyle(element).outlineStyle;

describe("TreeView", () => {
  it("閉じた枝の子の children は、開くまで読まない", async () => {
    const reads: string[] = [];
    const lazy = (id: string, children: () => TreeNode[]): TreeNode => ({
      id,
      label: id,
      get children() {
        reads.push(id);
        return children();
      },
    });
    const items = [lazy("root", () => [lazy("child", () => [{ id: "leaf", label: "leaf" }])])];
    render(<TreeView items={items} label="木" />);
    const closed = new Set(reads);
    await userEvent.click(screen.getByRole("treeitem", { name: "root" }));
    expect({ closed: [...closed], opened: [...new Set(reads)] }).toStrictEqual({
      closed: ["root"],
      opened: ["root", "child"],
    });
  });

  it("右の矢印のキーで、閉じた枝を開き、開いた枝では最初の子へ移る", async () => {
    render(<Collapsed />);
    await userEvent.tab();
    expect(item("src")).toHaveFocus();
    expect(item("src")).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{ArrowRight}");
    expect(item("src")).toHaveAttribute("aria-expanded", "true");
    expect(item("src")).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(item("index.ts")).toHaveFocus();
  });

  it("左の矢印のキーで、子から親へ移り、開いた枝を閉じる", async () => {
    render(<Expanded />);
    await userEvent.tab();
    expect(item("token.ts")).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(item("routes")).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(item("routes")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("treeitem", { name: "token.ts" })).toBeNull();
  });

  it("上下の矢印と Home と End で見えている項目の間を移り、フォーカスの移動では選ばない", async () => {
    render(<Expanded />);
    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}");
    expect(item("package.json")).toHaveFocus();
    expect(item("token.ts")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Home}");
    expect(item("src")).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(item("README.md")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(item("package.json")).toHaveFocus();
  });

  it("文字を打つと、その文字で始まる項目へ移り、続けて打つと並びで探す。同じ文字の繰り返しは巡る", async () => {
    render(<Expanded />);
    await userEvent.tab();
    await userEvent.keyboard("p");
    expect(item("package.json")).toHaveFocus();
    expect(item("token.ts")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Home}to");
    expect(item("token.ts")).toHaveFocus();
    await userEvent.keyboard("{End}");
    await userEvent.keyboard("zzz");
    expect(item("README.md")).toHaveFocus();
    await userEvent.keyboard("{Home}r");
    expect(item("routes")).toHaveFocus();
    await userEvent.keyboard("r");
    expect(item("README.md")).toHaveFocus();
  });

  it("Enter のキーで項目を選び、Tab のキーの順に入るのは 1 つの項目だけにする", async () => {
    render(<Expanded />);
    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(item("package.json")).toHaveAttribute("aria-selected", "true");
    expect(item("token.ts")).toHaveAttribute("aria-selected", "false");
    const tabStops = screen.getAllByRole("treeitem").filter((el) => el.tabIndex === 0);
    expect(tabStops).toEqual([item("package.json")]);
  });

  it("選ぶ操作の無い木では、Enter と Space のキーで枝を開閉する", async () => {
    render(<WithoutSelect />);
    await userEvent.tab();
    const states = [];
    for (const key of ["{Enter}", " ", " ", "{Enter}"]) {
      await userEvent.keyboard(key);
      states.push(item("src").getAttribute("aria-expanded"));
    }
    expect(states).toStrictEqual(["true", "false", "true", "false"]);
  });

  it("選ぶ操作のある木では、Space のキーで枝を開閉せず、選ばない", async () => {
    render(<Expanded />);
    await userEvent.tab();
    await userEvent.keyboard("{Home} ");
    expect([item("src").getAttribute("aria-expanded"), item("src").ariaSelected]).toStrictEqual([
      "true",
      "false",
    ]);
  });

  it("isTabStop を false にすると、どの項目も Tab のキーの順に入れない", () => {
    render(<TreeView defaultExpandedIds={["a"]} isTabStop={false} items={EDGE_ITEMS} label="値" />);
    expect(screen.getAllByRole("treeitem").map((el) => el.tabIndex)).toStrictEqual([-1, -1]);
  });

  it("木の端の上下の矢印と、閉じた根の左の矢印で、フォーカスが項目にあるうちに onEdge を呼び、端でない項目では呼ばない", async () => {
    const keys: string[] = [];
    const onEdge = (key: string) =>
      keys.push(`${key}:${document.activeElement?.getAttribute("role")}`);
    render(<TreeView items={EDGE_ITEMS} label="値" onEdge={onEdge} />);
    await userEvent.tab();
    await userEvent.keyboard(
      "{ArrowUp}{ArrowLeft}{ArrowRight}{ArrowRight}{ArrowLeft}{ArrowDown}{ArrowDown}",
    );
    expect(keys).toStrictEqual(["ArrowUp:treeitem", "ArrowLeft:treeitem", "ArrowDown:treeitem"]);
  });

  it("項目は 44 px の高さで押せ、枝を押すと開閉する", async () => {
    render(<Collapsed />);
    expect(item("src").getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(item("src"));
    expect(item("src")).toHaveAttribute("aria-expanded", "true");
    expect(item("index.ts")).toBeInTheDocument();
  });

  it("density を compact にすると、項目は 24 px の高さと 12 px の文字になる", () => {
    render(<Compact />);
    const height = item("src").getBoundingClientRect().height;
    expect(height).toBeGreaterThanOrEqual(24);
    expect(height).toBeLessThan(26);
    expect(getComputedStyle(item("src")).fontSize).toBe("12px");
  });

  it("content を渡すと、label の代わりに content を描き、タイプアヘッドは label で探す", async () => {
    render(<WithContent />);
    const bold = Array.from(item("user: {id: 42}").querySelectorAll("span")).find(
      (span) => getComputedStyle(span).fontWeight === "700",
    );
    expect(bold).toHaveTextContent("user:");
    await userEvent.tab();
    await userEvent.keyboard("n");
    expect(item("名前の項目")).toHaveFocus();
  });

  it("textSize を body-compact にすると、項目は 24 px の高さと 13 px の文字になり、選んだ項目を太字にしない（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<CompactBody />);
    for (const treeitem of screen.getAllByRole("treeitem")) {
      expect(treeitem.getBoundingClientRect().height).toBe(24);
      expect(getComputedStyle(treeitem).fontSize).toBe("13px");
      expect(getComputedStyle(treeitem).fontWeight).toBe("400");
    }
  });

  it("compact の項目は、フォーカスの輪を項目の内側に引く（packages/ui/adr/inset-focus-ring.md）", async () => {
    render(<CompactBody />);
    await userEvent.tab();
    const focused = present(document.activeElement);
    expect(focused).toHaveAttribute("role", "treeitem");
    expect(getComputedStyle(focused).outlineStyle).toBe("solid");
    expect(getComputedStyle(focused).outlineOffset).toBe("-2px");
  });

  describe("onDropItem", () => {
    const DROP_ITEMS: TreeNode[] = [
      {
        id: "src",
        label: "src",
        children: [
          { id: "src/lib", label: "lib", children: [{ id: "src/lib/a.ts", label: "a.ts" }] },
          { id: "src/index.ts", label: "index.ts" },
        ],
      },
      { id: "README.md", label: "README.md" },
    ];

    it("項目をドラッグし、枝の行に落とすとその枝の id で、葉の行に落とすとその葉の親の id で呼ぶ", () => {
      const onDropItem = vi.fn();
      render(
        <TreeView
          defaultExpandedIds={["src"]}
          items={DROP_ITEMS}
          label="木"
          onDropItem={onDropItem}
        />,
      );
      expect(item("README.md")).toHaveAttribute("draggable", "true");
      dragAndDrop(item("README.md"), item("src"));
      dragAndDrop(item("README.md"), item("index.ts"));
      dragAndDrop(item("index.ts"), item("README.md"));
      expect(onDropItem.mock.calls).toStrictEqual([
        ["README.md", "src"],
        ["README.md", "src"],
        ["src/index.ts", undefined],
      ]);
    });

    it("ドラッグの間は、落とす先の枝の行を primary-surface で塗り、根へ落とすときは木の全体に内側の輪を引く", async () => {
      render(
        <TreeView
          defaultExpandedIds={["src"]}
          items={DROP_ITEMS}
          label="木"
          onDropItem={vi.fn()}
        />,
      );
      const transfer = new DataTransfer();
      fireDrag("dragstart", item("README.md"), transfer);
      fireDrag("dragover", item("index.ts"), transfer);
      await expect.poll(() => isFilled(item("src"))).toBe(true);
      expect(outlineOf(screen.getByRole("tree"))).toBe("none");
      fireDrag("dragover", screen.getByRole("tree"), transfer);
      await expect.poll(() => isFilled(item("src"))).toBe(false);
      expect(outlineOf(screen.getByRole("tree"))).toBe("solid");
      fireDrag("dragend", item("README.md"), transfer);
      expect(outlineOf(screen.getByRole("tree"))).toBe("none");
    });

    it("閉じた枝の上で 500 ms 止まると、その枝を開く", async () => {
      render(
        <TreeView
          defaultExpandedIds={["src"]}
          items={DROP_ITEMS}
          label="木"
          onDropItem={vi.fn()}
        />,
      );
      const transfer = new DataTransfer();
      fireDrag("dragstart", item("README.md"), transfer);
      fireDrag("dragover", item("lib"), transfer);
      expect(item("lib")).toHaveAttribute("aria-expanded", "false");
      await expect.poll(() => item("lib").getAttribute("aria-expanded")).toBe("true");
      expect(item("a.ts")).toBeVisible();
    });

    it("木の外からのドラッグ（OS のファイル）では、落とす先を出さず、呼ばない", () => {
      const onDropItem = vi.fn();
      render(
        <TreeView
          defaultExpandedIds={["src"]}
          items={DROP_ITEMS}
          label="木"
          onDropItem={onDropItem}
        />,
      );
      const transfer = new DataTransfer();
      transfer.items.add(new File(["x"], "x.txt"));
      fireDrag("dragover", item("src"), transfer);
      expect(isFilled(item("src"))).toBe(false);
      fireDrag("drop", item("src"), transfer);
      expect(onDropItem).not.toHaveBeenCalled();
    });

    it("onDropItem を渡さないときは、項目をドラッグできない", () => {
      render(<TreeView items={DROP_ITEMS} label="木" />);
      expect(item("README.md")).not.toHaveAttribute("draggable");
    });
  });

  it("revealId の項目が後から木に出たら移り、onRevealed を呼ぶ。undefined に戻してから同じ id を渡すと、もう一度移る", async () => {
    const onRevealed = vi.fn();
    const before: TreeNode[] = [{ id: "a", label: "a", children: [] }];
    const after: TreeNode[] = [{ id: "a", label: "a", children: [{ id: "a/x", label: "x" }] }];
    const tree = (items: TreeNode[], revealId?: string) => (
      <TreeView items={items} label="木" onRevealed={onRevealed} revealId={revealId} />
    );
    const { rerender } = render(tree(before, "a/x"));
    rerender(tree(after, "a/x"));
    await expect.poll(() => document.activeElement).toBe(item("x"));
    expect(onRevealed).toHaveBeenCalledWith("a/x");
    item("a").focus();
    rerender(tree(after));
    rerender(tree(after, "a/x"));
    await expect.poll(() => document.activeElement).toBe(item("x"));
    expect(onRevealed).toHaveBeenCalledTimes(2);
  });

  it("revealId を渡すと、その項目の祖先の枝を開き、フォーカスをその項目へ移す", async () => {
    const items: TreeNode[] = [
      {
        id: "a",
        label: "a",
        children: [{ id: "a/b", label: "b", children: [{ id: "a/b/c", label: "c" }] }],
      },
    ];
    const { rerender } = render(<TreeView items={items} label="木" />);
    expect(screen.queryByRole("treeitem", { name: "c" })).toBeNull();
    rerender(<TreeView items={items} label="木" revealId="a/b/c" />);
    await expect.poll(() => document.activeElement).toBe(item("c"));
    expect(item("a")).toHaveAttribute("aria-expanded", "true");
    expect(item("b")).toHaveAttribute("aria-expanded", "true");
  });

  it("onRequestRename と onRequestDelete の有無に合わせて aria-keyshortcuts を付ける", () => {
    const noop = vi.fn();
    const { rerender } = render(<TreeView items={EDGE_ITEMS} label="木" />);
    expect(item("a")).not.toHaveAttribute("aria-keyshortcuts");
    rerender(<TreeView items={EDGE_ITEMS} label="木" onRequestRename={noop} />);
    expect(item("a")).toHaveAttribute("aria-keyshortcuts", "F2");
    rerender(<TreeView items={EDGE_ITEMS} label="木" onRequestDelete={noop} />);
    expect(item("a")).toHaveAttribute("aria-keyshortcuts", "Delete");
    rerender(
      <TreeView items={EDGE_ITEMS} label="木" onRequestDelete={noop} onRequestRename={noop} />,
    );
    expect(item("a")).toHaveAttribute("aria-keyshortcuts", "F2 Delete");
  });
});
