import { composeStories } from "@storybook/react-vite";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";
import { useState } from "react";

import type { TreeNode } from "../../base/TreeView/TreeView";
import { FileTree } from "./FileTree";
import { dragAndDrop, fireDrag } from "../../test/drag";
import { backgroundOf, tokenColor } from "../../test/token-color";
import * as stories from "./FileTree.stories";
import { htmlElement, present } from "../../test/present";

const { Default, NoSelection, ReadOnly, Empty, Pending } = composeStories(stories);

/** 50 ミリ秒後に決まる Promise。呼ぶ側が実行環境に問い合わせる間を表す。 */
const delayed = <T,>(value: T, ms = 50) =>
  new Promise<T>((resolve) => window.setTimeout(() => resolve(value), ms));

/** open を呼ぶまで解決しない Promise。操作の後に保存が終わる順を、実行の速さに依らず作る。 */
function createGate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** 保存を待ってから、作った項目を木に足して選ぶ呼び出し側（Node の実行環境の画面と同じ順）。until を渡すと、作成の保存は until が解決するまで待つ。 */
function DelayedSelectTree({ until }: { until?: Promise<void> }) {
  const [items, setItems] = useState<TreeNode[]>([
    { id: "index.js", label: "index.js" },
    { id: "package.json", label: "package.json" },
  ]);
  const [selectedId, setSelectedId] = useState<string | undefined>("index.js");
  return (
    <FileTree
      items={items}
      onCreate={(name) => {
        const save = () => {
          setItems((current) => [...current, { id: name, label: name }]);
          setSelectedId(name);
        };
        if (until) void until.then(save);
        else window.setTimeout(save, 50);
        return { id: name };
      }}
      onRename={(id, name) => {
        window.setTimeout(() => {
          setItems((current) => current.map((n) => (n.id === id ? { id: name, label: name } : n)));
          setSelectedId(name);
        }, 50);
        return { id: name };
      }}
      onSelect={setSelectedId}
      selectedId={selectedId}
    />
  );
}

/** ファイルの無い木で、保存を待ってから作った項目を木に足して選ぶ呼び出し側。until を渡すと、until が解決するまで待つ。 */
function EmptyDelayedTree({ until }: { until?: Promise<void> }) {
  const [items, setItems] = useState<TreeNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  return (
    <FileTree
      items={items}
      onCreate={(name) => {
        const save = () => {
          setItems([{ id: name, label: name }]);
          setSelectedId(name);
        };
        if (until) void until.then(save);
        else window.setTimeout(save, 50);
        return { id: name };
      }}
      onSelect={setSelectedId}
      selectedId={selectedId}
    />
  );
}

/** 項目の名前。ファイルの印の SVG の文字（拡張子の印）は読み上げから外しているので、名前に含めない。 */
const labels = () =>
  screen.getAllByRole("treeitem").map((item) => {
    const copy = htmlElement(item.cloneNode(true));
    for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    return copy.textContent;
  });

/** \ を含む名前を断る呼び出し側（Go のツールと同じ規則）。受け入れた名前は木に足さない。 */
function RefusingTree() {
  return (
    <FileTree
      items={[{ id: "index.js", label: "index.js" }]}
      onCreate={(name) =>
        name.includes("\\") ? { error: "名前に \\ は使えません。" } : { id: name }
      }
      onSelect={() => undefined}
      selectedId="index.js"
    />
  );
}

/** 名前を変えた項目を、保存を待ってから木に足し、選ぶ項目は変えない呼び出し側。fail のときは保存に失敗して木を変えない。 */
function RenameWithoutSelectTree({ fail = false }: { fail?: boolean }) {
  const [items, setItems] = useState<TreeNode[]>([
    { id: "index.js", label: "index.js" },
    { id: "package.json", label: "package.json" },
  ]);
  return (
    <FileTree
      items={items}
      onRename={(id, name) => {
        if (!fail) {
          window.setTimeout(() => {
            setItems((current) =>
              current.map((n) => (n.id === id ? { id: name, label: name } : n)),
            );
          }, 50);
        }
        return { id: name };
      }}
      onSelect={() => undefined}
      selectedId="index.js"
    />
  );
}

describe("FileTree", () => {
  // story の args の spy はテストの間で共有されるので、呼ばれた回数をテストごとに消す
  beforeEach(() => {
    for (const spy of [
      Default.args.onCreate,
      Default.args.onCreateDirectory,
      Default.args.onRename,
      Default.args.onDelete,
    ]) {
      vi.mocked(spy)?.mockClear();
    }
  });

  it("新しいファイルの欄は、選んだファイルのディレクトリの子の先頭に、ほかの行と同じ字下げで出る。Enter のキーで確定すると、そこに作り、作った項目にフォーカスが移る", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    expect(field).toHaveFocus();
    const row = present(field.closest("li"));
    const sibling = screen.getByRole("treeitem", { name: "server.js" });
    expect(row.nextElementSibling).toBe(sibling);
    expect(row).toHaveAttribute("aria-level", "2");
    expect(getComputedStyle(row).paddingInlineStart).toBe(
      getComputedStyle(sibling).paddingInlineStart,
    );
    expect(row.querySelector("[data-icon]")).not.toBeNull();

    await userEvent.keyboard("token.js{Enter}");
    expect(Default.args.onCreate).toHaveBeenCalledWith("token.js", "src");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("treeitem", { name: "token.js" })).toHaveFocus();
  });

  it("閉じたディレクトリを選んで新しいディレクトリを作ると、そのディレクトリを開き、中に欄を出す", async () => {
    render(<Default />);
    const src = screen.getByRole("treeitem", { name: "src" });
    await userEvent.click(src);
    expect(src).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "新しいディレクトリ" }));
    const field = screen.getByRole("textbox", { name: "新しいディレクトリの名前" });
    expect(field).toHaveFocus();
    expect(src).toHaveAttribute("aria-expanded", "true");
    expect(src.nextElementSibling).toBe(field.closest("li"));
    await userEvent.keyboard("lib{Enter}");
    expect(Default.args.onCreateDirectory).toHaveBeenCalledWith("lib", "src");
    expect(Default.args.onCreate).not.toHaveBeenCalled();
  });

  it("選んだファイルが閉じたディレクトリの中にあるときも、そのディレクトリを開いて欄を出す", async () => {
    render(<Default />);
    const src = screen.getByRole("treeitem", { name: "src" });
    src.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(src).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    expect(src).toHaveAttribute("aria-expanded", "true");
    expect(src.nextElementSibling).toBe(screen.getByRole("textbox").closest("li"));
  });

  it("名前の欄は Esc のキーでやめ、木を前のままにして、フォーカスを前の項目へ戻す", async () => {
    render(<Default />);
    const before = labels();
    const item = screen.getByRole("treeitem", { name: "package.json" });
    item.focus();
    await userEvent.keyboard("{F2}");
    await userEvent.keyboard("draft{Escape}");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(labels()).toEqual(before);
    expect(item).toHaveFocus();
    expect(Default.args.onRename).not.toHaveBeenCalled();
  });

  it("名前の欄で打つ文字、Delete のキー、クリックは、木の操作に使わない", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("pack{Delete}");
    expect(screen.getByRole("textbox")).toHaveValue("pack");
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("textbox"));
    expect(screen.getByRole("treeitem", { name: "src" })).toHaveAttribute("aria-expanded", "true");
  });

  it.each([
    ["同じディレクトリにある名前", "callback.js", "callback.js は、この場所に既にあります。"],
    ["/ を含む名前", "a/b.js", "名前に / は使えません。"],
    [". だけの名前", ".", ". と .. は名前に使えません。"],
    [".. だけの名前", "..", ". と .. は名前に使えません。"],
    ["空白だけの名前", "   ", "名前を入れてください。"],
  ])("%s は、Enter のキーで確定せず、欄を開いたまま行の下に理由を出す", async (_, name, reason) => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard(`${name}{Enter}`);
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(reason);
    expect(Default.args.onCreate).not.toHaveBeenCalled();
  });

  it("理由を出した後に名前を直すと、理由を消す", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("callback.js{Enter}");
    await userEvent.keyboard("{Backspace}{Backspace}ts");
    expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-invalid");
  });

  it("IME の変換を確定する Enter では、名前を確定しない", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("token.js");
    const field = screen.getByRole("textbox");
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
    );
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(Default.args.onCreate).not.toHaveBeenCalled();
  });

  it("空の名前のまま欄からフォーカスが外れると、やめる", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.click(document.body);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("誤りのある名前のまま欄からフォーカスが外れると、やめる", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("callback.js");
    await userEvent.click(document.body);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(Default.args.onCreate).not.toHaveBeenCalled();
  });

  it("誤りの無い名前のまま欄からフォーカスが外れると、確定する", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("token.js");
    await userEvent.click(document.body);
    expect(Default.args.onCreate).toHaveBeenCalledExactlyOnceWith("token.js", "src");
  });

  it("欄から Tab のキーで移ると確定し、フォーカスは移った先に残す", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("token.js");
    await userEvent.tab({ shift: true });
    expect(Default.args.onCreate).toHaveBeenCalledWith("token.js", "src");
    await expect.poll(() => Default.args.onCreate).toHaveBeenCalledWith("token.js", "src");
    expect(screen.getByRole("button", { name: "token.js の操作" })).toHaveFocus();
  });

  it("閉じたディレクトリの中の選んだ項目をメニューから名前の変更にすると、ディレクトリを開いて欄を出す", async () => {
    render(<Default />);
    const src = screen.getByRole("treeitem", { name: "src" });
    src.focus();
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(screen.getByRole("button", { name: "server.js の操作" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "名前を変える" }));
    expect(src).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("textbox", { name: "新しい名前" })).toHaveValue("server.js");
  });

  it("Esc のキーでやめた後に欄が外れても、確定しない", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("token.js{Escape}");
    await userEvent.click(document.body);
    expect(Default.args.onCreate).not.toHaveBeenCalled();
  });

  it("メニューから、選んだ項目の名前を行の中の欄で変え、削除する", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "server.js の操作" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "名前を変える" }));
    const field = screen.getByRole("textbox", { name: "新しい名前" });
    expect(field).toHaveFocus();
    expect(field).toHaveValue("server.js");
    expect(field.closest("[role=treeitem]")).toHaveAttribute("aria-level", "2");
    await userEvent.keyboard("app{Enter}");
    expect(Default.args.onRename).toHaveBeenCalledWith("src/server.js", "app.js");
    expect(labels()).toContain("app.js");

    await userEvent.click(screen.getByRole("button", { name: "app.js の操作" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "削除" }));
    await userEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(Default.args.onDelete).toHaveBeenCalledWith("src/server.js");
    expect(labels()).not.toContain("app.js");
  });

  it("木の項目で Delete のキーを押すと、その項目の名前を題にした確認のダイアログが開く。やめると閉じ、フォーカスが項目に戻る", async () => {
    render(<Default />);
    const item = screen.getByRole("treeitem", { name: "package.json" });
    item.focus();
    await userEvent.keyboard("{Delete}");
    const dialog = screen.getByRole("dialog", { name: "package.json を削除する" });
    expect(dialog).toBeInTheDocument();
    expect(Default.args.onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(item).toHaveFocus();
    expect(labels()).toContain("package.json");
    expect(Default.args.onDelete).not.toHaveBeenCalled();
  });

  it("木の項目で Delete のキーを押して確認のダイアログで確定すると、項目を消す", async () => {
    render(<Default />);
    screen.getByRole("treeitem", { name: "package.json" }).focus();
    await userEvent.keyboard("{Delete}");
    await userEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(Default.args.onDelete).toHaveBeenCalledWith("package.json");
    expect(labels()).not.toContain("package.json");
  });

  it("onDelete を渡さないときは、Delete のキーでダイアログを開かない", async () => {
    render(<ReadOnly />);
    const [item] = screen.getAllByRole("treeitem");
    present(item).focus();
    await userEvent.keyboard("{Delete}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("木の項目で F2 のキーを押すと、その行の名前が欄になり、拡張子の前までを選ぶ。Enter のキーで確定すると、フォーカスが項目に戻る", async () => {
    render(<Default />);
    const item = screen.getByRole("treeitem", { name: "package.json" });
    expect(item).toHaveAttribute("aria-keyshortcuts", "F2 Delete");
    item.focus();
    await userEvent.keyboard("{F2}");
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "新しい名前" });
    expect(item).toContainElement(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue("package.json");
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, "package".length]);
    await userEvent.keyboard("pkg{Enter}");
    expect(Default.args.onRename).toHaveBeenCalledWith("package.json", "pkg.json");
    expect(screen.getByRole("treeitem", { name: "pkg.json" })).toHaveFocus();
  });

  it("ディレクトリと、. で始まる名前の F2 では、名前の全体を選ぶ。名前を変えずに確定すると onRename を呼ばない", async () => {
    render(<Default />);
    screen.getByRole("treeitem", { name: "src" }).focus();
    await userEvent.keyboard("{F2}");
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "新しい名前" });
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 3]);
    await userEvent.keyboard("{End}{Enter}");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(Default.args.onRename).not.toHaveBeenCalled();
  });

  it("名前の変更では、自分の名前を同じ名前の誤りにせず、同じディレクトリのほかの名前を誤りにする", async () => {
    render(<Default />);
    screen.getByRole("treeitem", { name: "server.js" }).focus();
    await userEvent.keyboard("{F2}");
    await userEvent.keyboard("callback{Enter}");
    const field = screen.getByRole("textbox", { name: "新しい名前" });
    expect(field).toHaveAccessibleDescription("callback.js は、この場所に既にあります。");
    expect(Default.args.onRename).not.toHaveBeenCalled();
  });

  it("onRename を渡さないときは、F2 のキーで欄を開かない", async () => {
    render(<ReadOnly />);
    const [item] = screen.getAllByRole("treeitem");
    expect(item).not.toHaveAttribute("aria-keyshortcuts");
    present(item).focus();
    await userEvent.keyboard("{F2}");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("何も選んでいないときは、操作のメニューを出さず、いちばん上の段に作る", async () => {
    render(<NoSelection />);
    expect(screen.queryByRole("button", { name: /の操作$/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("README.md{Enter}");
    expect(NoSelection.args.onCreate).toHaveBeenCalledWith("README.md", undefined);
  });

  it("呼ぶ側が保存を待ってから作った項目を選ぶときも、選んだ後にその項目へフォーカスが移る", async () => {
    render(<DelayedSelectTree />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("util.js{Enter}");
    const item = await screen.findByRole("treeitem", { name: "util.js" });
    await expect.poll(() => document.activeElement).toBe(item);
  });

  it("保存を待つ間に矢印のキーで別の項目へ移ると、作った項目が出てもフォーカスを移さない", async () => {
    const gate = createGate();
    render(<DelayedSelectTree until={gate.opened} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("util.js{Enter}");
    const index = screen.getByRole("treeitem", { name: "index.js" });
    await expect.poll(() => document.activeElement).toBe(index);
    await userEvent.keyboard("{ArrowDown}");
    const moved = screen.getByRole("treeitem", { name: "package.json" });
    gate.open();
    await screen.findByRole("treeitem", { name: "util.js" });
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(document.activeElement).toBe(moved);
  });

  it("Esc でやめた後に選ぶ項目が変わっても、フォーカスを移さない", async () => {
    const gate = createGate();
    render(<DelayedSelectTree until={gate.opened} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("util.js{Enter}");
    const index = screen.getByRole("treeitem", { name: "index.js" });
    await expect.poll(() => document.activeElement).toBe(index);
    await userEvent.keyboard("{F2}{Escape}");
    await expect.poll(() => screen.queryByRole("textbox")).toBeNull();
    await expect.poll(() => document.activeElement).toBe(index);
    gate.open();
    await screen.findByRole("treeitem", { name: "util.js" });
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(screen.getByRole("treeitem", { name: "index.js" })).toHaveFocus();
  });

  it("呼ぶ側が保存を待ってから名前を変えた項目を選ぶときも、元の行が消えた後に新しい行へフォーカスが移る", async () => {
    render(<DelayedSelectTree />);
    screen.getByRole("treeitem", { name: "index.js" }).focus();
    await userEvent.keyboard("{F2}main{Enter}");
    const item = await screen.findByRole("treeitem", { name: "main.js" });
    await expect.poll(() => document.activeElement).toBe(item);
  });

  it("何も選んでいないときは、欄の行を木の先頭に、1 段目の字下げで出す", async () => {
    render(<NoSelection />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    const row = present(screen.getByRole("textbox").closest("li"));
    expect(screen.getByRole("tree").firstElementChild).toBe(row);
    expect(row).toHaveAttribute("aria-level", "1");
  });

  it("名前の欄の行は、ほかの項目と同じ 26 px の高さになる", async () => {
    render(<NoSelection />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    const row = present(screen.getByRole("textbox").closest("li"));
    expect(row.getBoundingClientRect().height).toBe(26);
  });

  it("ファイルが無いときも、新しいファイルの欄を出して作れる", async () => {
    render(<Empty />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    expect(screen.getByRole("tree")).toBeInTheDocument();
    await userEvent.keyboard("main.go{Enter}");
    expect(Empty.args.onCreate).toHaveBeenCalledWith("main.go", undefined);
  });

  it("題の右の操作は 28 px 四方、木の項目は 26 px の高さと 13 px の文字で押せる（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Default />);
    const targets = [
      screen.getByRole("button", { name: "新しいファイル" }),
      screen.getByRole("button", { name: "新しいディレクトリ" }),
      screen.getByRole("button", { name: "server.js の操作" }),
    ];
    for (const target of targets) {
      const rect = target.getBoundingClientRect();
      expect(rect.width).toBe(28);
      expect(rect.height).toBe(28);
    }
    for (const item of screen.getAllByRole("treeitem")) {
      expect(item.getBoundingClientRect().height).toBe(26);
      expect(getComputedStyle(item).fontSize).toBe("13px");
    }
  });

  it("ディレクトリの印は開閉で形が変わり、ファイルの印は拡張子の系統で変わる", async () => {
    render(<Default />);
    const iconOf = (name: string) =>
      screen
        .getByRole("treeitem", { name })
        .querySelector("[data-icon]")
        ?.getAttribute("data-icon");
    expect(iconOf("src")).toBe("directory-open");
    expect(iconOf("server.js")).toBe("code");
    expect(iconOf("package.json")).toBe("data");
    await userEvent.click(screen.getByRole("treeitem", { name: "src" }));
    expect(iconOf("src")).toBe("directory");
  });

  it("操作の props を渡さないときは、操作を出さない", () => {
    render(<ReadOnly />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("tree", { name: "ファイル" })).toBeInTheDocument();
  });

  it("ファイルが無いときは、木の代わりに文を出す", () => {
    render(<Empty />);
    expect(screen.getByText("ファイルがありません。")).toBeInTheDocument();
    expect(screen.queryByRole("tree")).toBeNull();
  });

  it("呼ぶ側が名前を断ると、欄を開いたまま、欄の下に呼ぶ側の理由を出す", async () => {
    render(<RefusingTree />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a\\b.go{Enter}");
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("名前に \\ は使えません。");
  });

  it("呼ぶ側が断った後に名前を直して Enter を押すと、確定して欄を閉じる", async () => {
    render(<RefusingTree />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a\\b.go{Enter}");
    await userEvent.clear(screen.getByRole("textbox", { name: "新しいファイルの名前" }));
    await userEvent.keyboard("ab.go{Enter}");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("呼ぶ側が断る名前のまま欄からフォーカスが外れると、やめる", async () => {
    render(<RefusingTree />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a\\b.go");
    await userEvent.click(document.body);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("呼ぶ側が Promise で名前を断ると、欄を開いたまま理由を出す", async () => {
    const onCreate = vi.fn(async () => ({ error: "taken.js は既にあります。" }));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("taken.js{Enter}");
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    await waitFor(() => expect(field).toHaveAccessibleDescription("taken.js は既にあります。"));
  });

  it("Promise で断られた後に名前を直して Enter を押すと、確定して欄を閉じる", async () => {
    const onCreate = vi.fn(async (name: string) =>
      name === "taken.js" ? { error: "taken.js は既にあります。" } : { id: name },
    );
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("taken.js{Enter}");
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    await waitFor(() => expect(field).toHaveAccessibleDescription("taken.js は既にあります。"));
    await userEvent.clear(field);
    await userEvent.keyboard("new.js{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });

  it("呼ぶ側の Promise が失敗したときは、欄を開いたまま理由を出す", async () => {
    const onCreate = vi.fn(() => Promise.reject(new Error("failed")));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a.js{Enter}");
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        "名前を確認できませんでした。もう一度試してください。",
      ),
    );
  });

  it("呼ぶ側が決めるまで、Enter を重ねても 1 回だけ呼ぶ", async () => {
    const onCreate = vi.fn(() => delayed({ id: "a.js" }));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a.js{Enter}{Enter}");
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("呼ぶ側が決めるまで、Esc を押しても欄を閉じない", async () => {
    const gate = createGate();
    const onCreate = vi.fn(() => gate.opened.then(() => ({ id: "a.js" })));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a.js{Enter}{Escape}");
    expect(screen.getByRole("textbox", { name: "新しいファイルの名前" })).toBeVisible();
  });

  it("呼ぶ側が決めるまで、別の欄を開くボタンを押しても欄を増やさない", async () => {
    const gate = createGate();
    const onCreate = vi.fn(() => gate.opened.then(() => ({ id: "a.js" })));
    render(
      <FileTree
        items={[]}
        onCreate={onCreate}
        onCreateDirectory={() => ({ id: "d" })}
        onSelect={() => undefined}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a.js{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "新しいディレクトリ" }));
    expect(screen.queryByRole("textbox", { name: "新しいディレクトリの名前" })).toBeNull();
  });

  it("待つ間にフォーカスが外れ、呼ぶ側が断ったときは、欄をやめる", async () => {
    const onCreate = vi.fn(() => delayed({ error: "taken.js は既にあります。" }));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("taken.js{Enter}");
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });

  it("待つ間にフォーカスが外れても、呼ぶ側が受け入れたときは、確定する", async () => {
    const onCreate = vi.fn(() => delayed({ id: "a.js" }));
    render(<FileTree items={[]} onCreate={onCreate} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("a.js{Enter}");
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("選んでいない項目の名前を変え、呼ぶ側が選ぶ項目を変えなくても、新しい行が出たらその行へフォーカスが移る", async () => {
    render(<RenameWithoutSelectTree />);
    screen.getByRole("treeitem", { name: "package.json" }).focus();
    await userEvent.keyboard("{F2}pkg{Enter}");
    const item = await screen.findByRole("treeitem", { name: "pkg.json" });
    await expect.poll(() => document.activeElement).toBe(item);
    expect(screen.getByRole("treeitem", { name: "index.js" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("呼ぶ側が返した項目が木に出ないときは、フォーカスを前の項目に置いたままにする", async () => {
    render(<RenameWithoutSelectTree fail />);
    const item = screen.getByRole("treeitem", { name: "package.json" });
    item.focus();
    await userEvent.keyboard("{F2}pkg{Enter}");
    await expect.poll(() => document.activeElement).toBe(item);
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(item).toHaveFocus();
  });

  it.each([
    ["新しいファイル", "新しいファイルの名前"],
    ["新しいディレクトリ", "新しいディレクトリの名前"],
  ])(
    "ファイルが無いときに「%s」の欄を Esc のキーでやめると、そのボタンへフォーカスを戻す",
    async (button, field) => {
      render(<Empty />);
      await userEvent.click(screen.getByRole("button", { name: button }));
      expect(screen.getByRole("textbox", { name: field })).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      await expect
        .poll(() => document.activeElement)
        .toBe(screen.getByRole("button", { name: button }));
    },
  );

  it("名前の欄は、自動の大文字、自動修正、スペルの検査を止める", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    expect(field).toHaveAttribute("autocapitalize", "off");
    expect(field).toHaveAttribute("autocorrect", "off");
    expect(field).toHaveAttribute("spellcheck", "false");
  });

  it("名前の欄は、フォーカスの輪を自分の枠に重ねて引き、欄の行には輪を引かない", async () => {
    render(<Default />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    const field = screen.getByRole("textbox", { name: "新しいファイルの名前" });
    const fieldStyle = getComputedStyle(field);
    expect(fieldStyle.outlineStyle).toBe("solid");
    expect(fieldStyle.outlineWidth).toBe("2px");
    expect(fieldStyle.outlineOffset).toBe("-2px");
    expect(getComputedStyle(present(field.closest("li"))).outlineStyle).toBe("none");
  });

  it("ファイルが無い木で、呼ぶ側が保存を待ってから作った項目を足すときも、その項目へフォーカスが移る", async () => {
    render(<EmptyDelayedTree />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("index.js{Enter}");
    const item = await screen.findByRole("treeitem", { name: "index.js" });
    await expect.poll(() => document.activeElement).toBe(item);
  });

  it("保存を待つ間に項目をクリックすると、作った項目が出てもフォーカスを移さない", async () => {
    const gate = createGate();
    render(<DelayedSelectTree until={gate.opened} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("util.js{Enter}");
    const clicked = screen.getByRole("treeitem", { name: "package.json" });
    await userEvent.click(clicked);
    gate.open();
    await screen.findByRole("treeitem", { name: "util.js" });
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(clicked).toHaveFocus();
  });

  it("ファイルが無い木で確定した後、項目が出る前にボタンへ移ると、項目が出てもフォーカスを移さない", async () => {
    const gate = createGate();
    render(<EmptyDelayedTree until={gate.opened} />);
    const button = screen.getByRole("button", { name: "新しいファイル" });
    await userEvent.click(button);
    await userEvent.keyboard("index.js{Enter}");
    button.focus();
    gate.open();
    await screen.findByRole("treeitem", { name: "index.js" });
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    expect(button).toHaveFocus();
  });

  it("ファイルが無い木で作った後に、最後の項目が消えると、空の文を出す", async () => {
    const { rerender } = render(
      <FileTree items={[]} onCreate={(name) => ({ id: name })} onSelect={() => undefined} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("index.js{Enter}");
    rerender(
      <FileTree
        items={[{ id: "index.js", label: "index.js" }]}
        onCreate={(name) => ({ id: name })}
        onSelect={() => undefined}
      />,
    );
    rerender(
      <FileTree items={[]} onCreate={(name) => ({ id: name })} onSelect={() => undefined} />,
    );
    expect(screen.getByText("ファイルがありません。")).toBeInTheDocument();
  });

  it("ファイルが無い木で作った項目を待つ間に、作成を始め直して Esc のキーでやめると、空の文を出す", async () => {
    render(<FileTree items={[]} onCreate={(name) => ({ id: name })} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("index.js{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("ファイルがありません。")).toBeInTheDocument();
  });
  it("起動を待つ pending のときは、木も、空の文も、待ちの文も、操作のボタンも出さない", () => {
    render(<Pending />);
    expect({
      region: screen.getByRole("region", { name: "ファイル" }) !== null,
      tree: screen.queryByRole("tree"),
      status: screen.queryByRole("status"),
      empty: screen.queryByText("ファイルがありません。"),
      button: screen.queryByRole("button"),
    }).toStrictEqual({ region: true, tree: null, status: null, empty: null, button: null });
  });

  it("sidebar では、一覧の面を surface-pane-side で塗り、操作のボタンと行の hover の面を 1 段濃い surface-ground にする", async () => {
    render(<Default sidebar />);
    const pane = screen.getByRole("region", { name: "ファイル" });
    expect(getComputedStyle(pane).backgroundColor).toBe(tokenColor("surface-pane-side"));
    const ground = tokenColor("surface-ground");
    expect(ground).not.toBe(tokenColor("surface-pane-side"));
    const button = htmlElement(screen.getAllByRole("button")[0]);
    await userEvent.hover(button);
    await expect.poll(() => getComputedStyle(button).backgroundColor).toBe(ground);
    const row = htmlElement(
      screen.getAllByRole("treeitem").find((item) => item.getAttribute("aria-selected") !== "true"),
    );
    await userEvent.hover(row);
    await expect.poll(() => getComputedStyle(row).backgroundColor).toBe(ground);
  });

  describe("移す操作", () => {
    beforeEach(() => vi.mocked(Default.args.onMove)?.mockClear());

    const openMoveDialog = async (name: string) => {
      await userEvent.click(screen.getByRole("button", { name: `${name} の操作` }));
      await userEvent.click(screen.getByRole("menuitem", { name: "移動" }));
      return within(screen.getByRole("dialog", { name: `${name} を移す` }));
    };

    it("メニューの「移動」で、ディレクトリだけの木の先頭にルートを置いたダイアログを開き、いまの親を選んでおく", async () => {
      render(<Default />);
      const dialog = await openMoveDialog("server.js");
      const tree = within(dialog.getByRole("tree", { name: "移す先" }));
      expect(tree.getAllByRole("treeitem").map((row) => row.textContent)).toStrictEqual([
        "プロジェクトのルート",
        "src",
      ]);
      expect(tree.getByRole("treeitem", { name: "src" })).toHaveAttribute("aria-selected", "true");
    });

    it("testIds を、移す先を選ぶダイアログと、移動するのボタン、やめるのボタンに付ける", async () => {
      render(
        <Default
          testIds={{ moveDialog: "dialog", moveConfirm: "confirm", moveCancel: "cancel" }}
        />,
      );
      const dialog = await openMoveDialog("server.js");
      expect(screen.getByTestId("dialog")).toBe(
        screen.getByRole("dialog", { name: "server.js を移す" }),
      );
      expect(screen.getByTestId("confirm")).toBe(dialog.getByRole("button", { name: "移動する" }));
      expect(screen.getByTestId("cancel")).toBe(dialog.getByRole("button", { name: "やめる" }));
    });

    it("marks を渡すと移動ダイアログの各要素に目印を付け、渡さないと付けない", async () => {
      const { unmount } = render(
        <FileTree
          items={FILE_ITEMS}
          marks={{
            moveDialog: { "data-element": "ダイアログ本体" },
            moveTitle: { "data-element": "ダイアログ見出し" },
            moveTree: { "data-element": "移す先のディレクトリ一覧", "data-kind": "入力" },
            moveError: { "data-element": "移す先の誤りの文" },
            moveCancel: { "data-element": "「やめる」ボタン", "data-kind": "操作" },
            moveConfirm: { "data-element": "「移動する」ボタン", "data-kind": "操作" },
          }}
          onMove={() => ({ error: "同じ名前の項目があります" })}
          onSelect={() => undefined}
          selectedId="src/server.js"
          testIds={{
            moveDialog: "dialog",
            moveTitle: "title",
            moveTree: "tree",
            moveError: "error",
            moveCancel: "cancel",
            moveConfirm: "confirm",
          }}
        />,
      );
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      await userEvent.click(screen.getByTestId("confirm"));
      expect(screen.getByTestId("dialog")).toHaveAttribute("data-element", "ダイアログ本体");
      expect(screen.getByTestId("title")).toHaveAttribute("data-element", "ダイアログ見出し");
      expect(screen.getByTestId("tree")).toHaveAttribute(
        "data-element",
        "移す先のディレクトリ一覧",
      );
      expect(screen.getByTestId("tree")).toHaveAttribute("data-kind", "入力");
      expect(screen.getByTestId("error")).toHaveAttribute("data-element", "移す先の誤りの文");
      expect(screen.getByTestId("cancel")).toHaveAttribute("data-element", "「やめる」ボタン");
      expect(screen.getByTestId("cancel")).toHaveAttribute("data-kind", "操作");
      expect(screen.getByTestId("confirm")).toHaveAttribute("data-element", "「移動する」ボタン");
      expect(screen.getByTestId("confirm")).toHaveAttribute("data-kind", "操作");
      unmount();

      const plain = render(<Default />);
      await openMoveDialog("server.js");
      expect(
        plain.container.querySelector("[data-element], [data-kind], [data-repeat]"),
      ).toBeNull();
    });

    it("ダイアログで移す先を選んで「移動する」を押すと移し、ダイアログを閉じ、移した項目にフォーカスを移す", async () => {
      render(<Default />);
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      expect(Default.args.onMove).toHaveBeenCalledWith("src/server.js", undefined);
      expect(screen.queryByRole("dialog")).toBeNull();
      await expect
        .poll(() => document.activeElement)
        .toBe(screen.getByRole("treeitem", { name: "server.js" }));
      expect(screen.getByRole("treeitem", { name: "server.js" })).toHaveAttribute(
        "aria-level",
        "1",
      );
    });

    it("ダイアログを「やめる」で閉じると、フォーカスを操作のメニューのボタンへ戻す", async () => {
      render(<Default />);
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("button", { name: "やめる" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      await expect
        .poll(() => document.activeElement)
        .toBe(screen.getByRole("button", { name: "server.js の操作" }));
    });

    it("呼ぶ側が Promise で断ると、ダイアログを開いたまま理由を出し、決まるまで「移動する」を重ねて受けない", async () => {
      const gate = createGate();
      const onMove = vi.fn(() => gate.opened.then(() => ({ error: "移せませんでした。" })));
      render(
        <FileTree
          defaultExpandedIds={["src"]}
          items={FILE_ITEMS}
          onMove={onMove}
          onSelect={() => undefined}
          selectedId="src/server.js"
        />,
      );
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }), { force: true });
      gate.open();
      expect(await dialog.findByRole("alert")).toHaveTextContent("移せませんでした。");
      expect(onMove).toHaveBeenCalledTimes(1);
    });

    it("呼ぶ側の移す処理が失敗すると、ダイアログでは木の下に、ドラッグ＆ドロップでは一覧の下に、移せなかった理由を出す", async () => {
      const onMove = vi.fn(() => Promise.reject(new Error("ENOENT")));
      render(
        <FileTree
          defaultExpandedIds={["src"]}
          items={FILE_ITEMS}
          onMove={onMove}
          onSelect={() => undefined}
          selectedId="src/server.js"
        />,
      );
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "移せませんでした。もう一度試してください。",
      );
      await userEvent.click(dialog.getByRole("button", { name: "やめる" }));

      dragAndDrop(
        screen.getByRole("treeitem", { name: "package.json" }),
        screen.getByRole("treeitem", { name: "src" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "移せませんでした。もう一度試してください。",
      );
    });

    it("canMoveInto が false を返すディレクトリとその下は、ダイアログの木に出さず、ドラッグ＆ドロップの落とす先にしない", async () => {
      const items: TreeNode[] = [
        {
          id: "node_modules",
          label: "node_modules",
          children: [{ id: "node_modules/react", label: "react", children: [] }],
        },
        ...FILE_ITEMS,
      ];
      render(
        <Default
          canMoveInto={(id) => id !== "node_modules"}
          defaultExpandedIds={["src", "node_modules"]}
          items={items}
        />,
      );
      const dialog = await openMoveDialog("server.js");
      expect(
        within(dialog.getByRole("tree", { name: "移す先" }))
          .getAllByRole("treeitem")
          .map((row) => row.textContent),
      ).toStrictEqual(["プロジェクトのルート", "src"]);
      await userEvent.click(dialog.getByRole("button", { name: "やめる" }));

      // 述語は親の node_modules だけに false を返す。その下の react も落とす先にしない
      for (const name of ["react", "node_modules"]) {
        const transfer = new DataTransfer();
        const target = screen.getByRole("treeitem", { name });
        fireDrag("dragstart", screen.getByRole("treeitem", { name: "server.js" }), transfer);
        fireDrag("dragover", target, transfer);
        for (const dropped of ["react", "node_modules"]) {
          expect(
            getComputedStyle(screen.getByRole("treeitem", { name: dropped })).backgroundColor,
          ).not.toBe(tokenColor("primary-surface"));
        }
        expect(
          getComputedStyle(screen.getByRole("tree", { name: "ファイル" })).outlineStyle,
        ).not.toBe("solid");
        fireDrag("drop", target, transfer);
      }
      expect(Default.args.onMove).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("いまの親を選んで「移動する」を押すと、onMove を呼ばずにダイアログを閉じる", async () => {
      render(<Default />);
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      expect(Default.args.onMove).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("移す先に同じ名前があるときと、ディレクトリを自分の中へ移すときは、onMove を呼ばず、ダイアログを開いたまま理由を出す", async () => {
      render(<Default items={[...FILE_ITEMS, { id: "server.js", label: "server.js" }]} />);
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      expect(dialog.getByRole("alert")).toHaveTextContent(
        "server.js は既にあります。別の名前にしてください。",
      );
      await userEvent.click(dialog.getByRole("button", { name: "やめる" }));
      expect(Default.args.onMove).not.toHaveBeenCalled();
    });

    it("ディレクトリを自分の下へ移すときは理由を出し、自分の行へ落としたときは何もしない", async () => {
      const items: TreeNode[] = [
        { id: "src", label: "src", children: [{ id: "src/lib", label: "lib", children: [] }] },
      ];
      render(<Default items={items} selectedId="src" />);
      const dialog = await openMoveDialog("src");
      await userEvent.click(dialog.getByRole("treeitem", { name: "src" }));
      await userEvent.click(dialog.getByRole("treeitem", { name: "lib" }));
      await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
      expect(dialog.getByRole("alert")).toHaveTextContent(
        "ディレクトリを、自分の中へは移せません。",
      );
      await userEvent.click(dialog.getByRole("button", { name: "やめる" }));

      const src = screen.getByRole("treeitem", { name: "src" });
      dragAndDrop(src, src);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(Default.args.onMove).not.toHaveBeenCalled();
    });

    it("ダイアログの「プロジェクトのルート」の行は、押しても木を閉じない", async () => {
      render(<Default />);
      const dialog = await openMoveDialog("server.js");
      await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
      expect(dialog.getByRole("treeitem", { name: "src" })).toBeVisible();
      expect(dialog.getByRole("treeitem", { name: "プロジェクトのルート" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });

    it("ドラッグ＆ドロップで、ディレクトリの行へ落とすとそこへ、ファイルの行へ落とすとそのファイルのディレクトリへ移す", async () => {
      render(<Default />);
      dragAndDrop(
        screen.getByRole("treeitem", { name: "package.json" }),
        screen.getByRole("treeitem", { name: "callback.js" }),
      );
      expect(Default.args.onMove).toHaveBeenLastCalledWith("package.json", "src");
      await expect
        .poll(() => document.activeElement)
        .toBe(screen.getByRole("treeitem", { name: "package.json" }));
      dragAndDrop(screen.getByRole("treeitem", { name: "server.js" }), screen.getByRole("tree"));
      expect(Default.args.onMove).toHaveBeenLastCalledWith("src/server.js", undefined);
    });

    it("ドラッグ＆ドロップで断る先に落とすと、木の下に理由を出し、次に移すと消す", () => {
      render(<Default items={[...FILE_ITEMS, { id: "server.js", label: "server.js" }]} />);
      const tree = screen.getByRole("tree", { name: "ファイル" });
      dragAndDrop(
        htmlElement(within(tree).getAllByRole("treeitem", { name: "server.js" })[0]),
        tree,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        "server.js は既にあります。別の名前にしてください。",
      );
      expect(Default.args.onMove).not.toHaveBeenCalled();
      dragAndDrop(
        screen.getByRole("treeitem", { name: "package.json" }),
        screen.getByRole("treeitem", { name: "src" }),
      );
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("いまの親へ落としたときは、onMove を呼ばない", () => {
      render(<Default />);
      dragAndDrop(
        screen.getByRole("treeitem", { name: "server.js" }),
        screen.getByRole("treeitem", { name: "src" }),
      );
      expect(Default.args.onMove).not.toHaveBeenCalled();
    });
  });
});

const FILE_ITEMS = stories.default.args.items;

/** 色の文字列を、canvas に塗って sRGB の相対輝度にする。computed の色の形式に依らず読むためである。 */
const luminance = (color: string) => {
  const context = present(document.createElement("canvas").getContext("2d"));
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data]
    .slice(0, 3)
    .map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

describe("FileTree の薄い項目", () => {
  const items: TreeNode[] = [
    { id: "index.js", label: "index.js" },
    {
      id: "node_modules",
      label: "node_modules",
      children: [{ id: "node_modules/cookie", label: "cookie", children: [] }],
    },
    { id: "package-lock.json", label: "package-lock.json" },
  ];
  const muted = ["node_modules", "package-lock.json"];
  const nameColor = (row: HTMLElement) =>
    getComputedStyle(row.querySelector("[class*=muted]") ?? row).color;
  const row = (name: string) => screen.getByRole("treeitem", { name });

  afterEach(() => document.documentElement.removeAttribute("data-theme"));

  it("渡した項目の名前だけを薄くし、中の項目とアイコンの色は変えない", () => {
    render(
      <FileTree
        defaultExpandedIds={["node_modules"]}
        items={items}
        mutedIds={muted}
        onSelect={() => undefined}
      />,
    );
    const secondary = tokenColor("text-secondary");
    expect(secondary).not.toBe(tokenColor("text"));
    expect(nameColor(row("node_modules"))).toBe(secondary);
    expect(nameColor(row("package-lock.json"))).toBe(secondary);
    expect(nameColor(row("cookie"))).toBe(tokenColor("text"));
    expect(nameColor(row("index.js"))).toBe(tokenColor("text"));
    const iconColors = (name: string) =>
      [...row(name).querySelectorAll("svg")].map((svg) => getComputedStyle(svg).color);
    const plain = iconColors("package-lock.json");
    cleanup();
    render(<FileTree items={items} onSelect={() => undefined} />);
    expect(iconColors("package-lock.json")).toStrictEqual(plain);
  });

  it.each(["light", "dark"])(
    "%s で、薄い名前は選んでも薄いままで、面とのコントラスト比が 4.5:1 以上ある",
    async (theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      for (const state of [
        {},
        { selectedId: "package-lock.json" },
        { currentId: "package-lock.json" },
      ]) {
        for (const sidebar of [false, true]) {
          render(
            <FileTree
              items={items}
              mutedIds={muted}
              onSelect={() => undefined}
              sidebar={sidebar}
              {...state}
            />,
          );
          const target = row("package-lock.json");
          expect(nameColor(target)).toBe(tokenColor("text-secondary"));
          for (const hovered of [false, true]) {
            if (hovered) await userEvent.hover(target);
            await Promise.all(target.getAnimations().map((animation) => animation.finished));
            expect(contrast(nameColor(target), backgroundOf(target))).toBeGreaterThanOrEqual(4.5);
          }
          await userEvent.unhover(target);
          cleanup();
        }
      }
    },
  );

  it.each([
    ["add", "+", "新しいファイル", "diff-add"],
    ["change", "~", "変更あり", "diff-change"],
  ] as const)(
    "薄い項目にも、未保存の点と %s の記号を、薄くない項目と同じ見た目で出す",
    (change, symbol, meaning, token) => {
      const state = { unsaved: true, change };
      render(
        <FileTree
          fileStates={
            new Map([
              ["index.js", state],
              ["package-lock.json", state],
            ])
          }
          items={items}
          mutedIds={muted}
          onSelect={() => undefined}
        />,
      );
      const marks = (name: string) => {
        const target = row(`${name} 、未保存 、${meaning}`);
        const dot = htmlElement(target.querySelector("[class*=unsaved]"));
        const sign = within(target).getByText(symbol);
        expect(dot).toBeVisible();
        expect(sign).toBeVisible();
        const { width, height } = dot.getBoundingClientRect();
        const { borderWidth, borderStyle, borderColor } = getComputedStyle(dot);
        const { color } = getComputedStyle(sign);
        return { width, height, borderWidth, borderStyle, borderColor, color };
      };

      const plain = marks("index.js");
      expect(plain.width).toBeGreaterThan(0);
      expect(plain.height).toBeGreaterThan(0);
      expect(plain.borderColor).toBe(tokenColor("text"));
      expect(plain.color).toBe(tokenColor(token));
      expect(marks("package-lock.json")).toStrictEqual(plain);
    },
  );
});

describe("FileTree の印と開いたファイル", () => {
  const items: TreeNode[] = [
    { id: "src", label: "src", children: [{ id: "src/app.js", label: "app.js" }] },
    { id: "index.js", label: "index.js" },
  ];
  const states = new Map([
    ["src", { unsaved: true, change: "inner" }],
    ["src/app.js", { unsaved: true, change: "add" }],
    ["index.js", { change: "change" }],
  ] as const);

  it("印の意味を名前に足し、ディレクトリの印は閉じている間だけ出す", async () => {
    render(<FileTree fileStates={states} items={items} onSelect={() => undefined} />);
    expect(screen.getByRole("treeitem", { name: "index.js 、変更あり" })).toBeInTheDocument();
    const directory = screen.getByRole("treeitem", { name: "src 、未保存 、中に変更あり" });
    await userEvent.click(directory);
    expect(screen.getByRole("treeitem", { name: "src" })).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("treeitem", { name: "app.js 、未保存 、新しいファイル" }),
    ).toBeInTheDocument();
  });

  it("ディレクトリを選んでも、開いたファイルは aria-current と主の色の面のままにする", () => {
    render(
      <FileTree currentId="index.js" items={items} onSelect={() => undefined} selectedId="src" />,
    );
    const current = screen.getByRole("treeitem", { name: "index.js" });
    const selected = screen.getByRole("treeitem", { name: "src" });
    expect(current).toHaveAttribute("aria-current", "true");
    expect(selected).not.toHaveAttribute("aria-current");
    expect(getComputedStyle(current).backgroundColor).toBe(tokenColor("primary-surface"));
    expect(getComputedStyle(selected).backgroundColor).toBe(tokenColor("surface-ground"));
  });
});
