import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { fn, within } from "storybook/test";

import type { TreeNode } from "../../base/TreeView/TreeView";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { FileTree, type FileTreeProps } from "./FileTree";
import styles from "./FileTree.stories.module.css";

const FILES: TreeNode[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "src/server.js", label: "server.js" },
      { id: "src/callback.js", label: "callback.js" },
    ],
  },
  { id: "package.json", label: "package.json" },
];

const insert = (nodes: readonly TreeNode[], parentId: string | undefined, node: TreeNode) =>
  parentId === undefined
    ? [node, ...nodes]
    : nodes.map(
        (n): TreeNode =>
          n.id === parentId
            ? { ...n, children: [node, ...(n.children ?? [])] }
            : n.children
              ? { ...n, children: insert(n.children, parentId, node) }
              : n,
      );

const update = (
  nodes: readonly TreeNode[],
  id: string,
  change: (node: TreeNode) => TreeNode | undefined,
): TreeNode[] =>
  nodes.flatMap((n) => {
    if (n.id === id) {
      const next = change(n);
      return next ? [next] : [];
    }
    return [n.children ? { ...n, children: update(n.children, id, change) } : n];
  });

const nodeOf = (nodes: readonly TreeNode[], id: string): TreeNode | undefined => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = node.children && nodeOf(node.children, id);
    if (found) return found;
  }
  return undefined;
};

/** 項目と、その下の項目の id を、新しい親のパスに付け替える。 */
const rebase = (node: TreeNode, parentId: string | undefined): TreeNode => {
  const id = parentId === undefined ? node.label : `${parentId}/${node.label}`;
  return { ...node, id, children: node.children?.map((child) => rebase(child, id)) };
};

const labelOf = (nodes: readonly TreeNode[], id: string): string | undefined => {
  for (const node of nodes) {
    if (node.id === id) return node.label;
    const found = node.children && labelOf(node.children, id);
    if (found) return found;
  }
  return undefined;
};

/** 木と選んだ項目を state で持ち、作成、名前の変更で木を書き換える例。作った項目を選ぶ。削除は ConfirmDialog で確認してから書き換える。渡した spy も呼ぶ。 */
function FileTreeExample(props: Omit<FileTreeProps, "onSelect">) {
  const [items, setItems] = useState(props.items);
  const [selectedId, setSelectedId] = useState(props.selectedId);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | undefined>(undefined);
  const pendingLabel = pendingDeleteId === undefined ? "" : labelOf(items, pendingDeleteId);
  const childId = (parentId: string | undefined, name: string) =>
    parentId === undefined ? name : `${parentId}/${name}`;
  return (
    <>
      <FileTree
        {...props}
        items={items}
        onCreate={
          props.onCreate &&
          ((name, parentId) => {
            void props.onCreate?.(name, parentId);
            setItems(insert(items, parentId, { id: childId(parentId, name), label: name }));
            setSelectedId(childId(parentId, name));
            return { id: childId(parentId, name) };
          })
        }
        onCreateDirectory={
          props.onCreateDirectory &&
          ((name, parentId) => {
            void props.onCreateDirectory?.(name, parentId);
            setItems(
              insert(items, parentId, { id: childId(parentId, name), label: name, children: [] }),
            );
            setSelectedId(childId(parentId, name));
            return { id: childId(parentId, name) };
          })
        }
        onDelete={props.onDelete && ((id) => setPendingDeleteId(id))}
        onRename={
          props.onRename &&
          ((id, name) => {
            void props.onRename?.(id, name);
            setItems(update(items, id, (node) => ({ ...node, label: name })));
            setSelectedId(id);
            return { id };
          })
        }
        onMove={
          props.onMove &&
          ((id, parentId) => {
            void props.onMove?.(id, parentId);
            const node = nodeOf(items, id);
            if (!node) return { error: "移す項目が見つかりません。" };
            const moved = rebase(node, parentId);
            setItems(
              insert(
                update(items, id, () => undefined),
                parentId,
                moved,
              ),
            );
            setSelectedId(moved.id);
            return { id: moved.id };
          })
        }
        onSelect={setSelectedId}
        selectedId={selectedId}
      />
      <ConfirmDialog
        confirmLabel="削除する"
        isOpen={pendingDeleteId !== undefined}
        onCancel={() => setPendingDeleteId(undefined)}
        onConfirm={() => {
          if (pendingDeleteId === undefined) return;
          props.onDelete?.(pendingDeleteId);
          setItems(update(items, pendingDeleteId, () => undefined));
          if (pendingDeleteId === selectedId) setSelectedId(undefined);
          setPendingDeleteId(undefined);
        }}
        title={`${pendingLabel} を削除する`}
      >
        {pendingLabel} を削除する。削除したファイルは戻せない。
      </ConfirmDialog>
    </>
  );
}

const optionalHandlers: Pick<
  ComponentProps<typeof FileTree>,
  "onCreate" | "onCreateDirectory" | "onRename" | "onMove" | "onDelete"
> = {
  onCreate: fn(),
  onCreateDirectory: fn(),
  onRename: fn(),
  onMove: fn(),
  onDelete: fn(),
};

const meta = {
  title: "コンポーネント/Case/FileTree",
  component: FileTreeExample,
  args: {
    ...optionalHandlers,
    items: FILES,
    defaultExpandedIds: ["src"],
    selectedId: "src/server.js",
  },
  decorators: [
    (Story) => (
      <div className={styles["frame"]}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileTreeExample>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "選んでいる" };
export const NoSelection: Story = { name: "選んでいない", args: { selectedId: undefined } };
export const Creating: Story = {
  name: "新しいファイルの名前を入れている",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "新しいファイル" }));
  },
};
export const Renaming: Story = {
  name: "名前を変えている",
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("treeitem", { name: "server.js" }).focus();
    await userEvent.keyboard("{F2}");
  },
};
export const NameError: Story = {
  name: "名前に誤りがある",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "新しいファイル" }));
    await userEvent.keyboard("callback.js{Enter}");
  },
};
export const Menu: Story = {
  name: "操作のメニューを開いている",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "server.js の操作" }));
  },
};
export const Moving: Story = {
  name: "移す先を選んでいる",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "server.js の操作" }));
    await userEvent.click(canvas.getByRole("menuitem", { name: "移動" }));
  },
};
export const MoveError: Story = {
  name: "移す先に同じ名前がある",
  args: {
    items: [...FILES, { id: "server.js", label: "server.js" }],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "server.js の操作" }));
    await userEvent.click(canvas.getByRole("menuitem", { name: "移動" }));
    const dialog = within(canvas.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("treeitem", { name: "プロジェクトのルート" }));
    await userEvent.click(dialog.getByRole("button", { name: "移動する" }));
  },
};
export const Muted: Story = {
  name: "薄い項目がある",
  args: {
    items: [
      ...FILES,
      {
        id: "node_modules",
        label: "node_modules",
        children: [{ id: "node_modules/cookie", label: "cookie", children: [] }],
      },
      { id: "package-lock.json", label: "package-lock.json" },
    ],
    mutedIds: ["node_modules", "package-lock.json"],
    defaultExpandedIds: ["src", "node_modules"],
    currentId: "package-lock.json",
    selectedId: "package-lock.json",
  },
};
export const ReadOnly: Story = {
  name: "操作なし",
  args: {
    onCreate: undefined,
    onCreateDirectory: undefined,
    onRename: undefined,
    onMove: undefined,
    onDelete: undefined,
  },
};
export const Empty: Story = { name: "空", args: { items: [], selectedId: undefined } };
export const Pending: Story = { name: "起動を待つ空", args: { state: { kind: "pending" } } };
export const Loading: Story = {
  name: "読み込み中",
  args: { state: { kind: "loading", label: "ファイルを読み込んでいます" } },
};
export const Error: Story = {
  name: "エラー",
  args: { state: { kind: "error", title: "ファイルの一覧を読めませんでした" } },
};
