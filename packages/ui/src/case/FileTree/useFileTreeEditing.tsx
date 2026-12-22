import { useRef, useState } from "react";

import { FileIcon } from "../../base/FileIcon/FileIcon";
import type { TreeEditor, TreeNode } from "../../base/TreeView/TreeView";
import type { FileTreeProps, FileTreeResult } from "./FileTree";
import { type Found, find } from "./file-tree-model";
import { NameField } from "./NameField";

type Editing =
  | { kind: "file"; parentId: string | undefined }
  | { kind: "directory"; parentId: string | undefined }
  | { kind: "rename"; id: string };

const FIELD_LABEL: Record<Editing["kind"], string> = {
  file: "新しいファイルの名前",
  directory: "新しいディレクトリの名前",
  rename: "新しい名前",
};

type UseFileTreeEditingOptions = Pick<
  FileTreeProps,
  "onCreate" | "onCreateDirectory" | "onRename"
> & {
  items: readonly TreeNode[];
  selected: Found | undefined;
};

/** 名前の欄の状態。作成と名前の変更を始め、確定とやめるを受け、TreeView に渡す欄を作る。 */
export function useFileTreeEditing({
  items,
  selected,
  onCreate,
  onCreateDirectory,
  onRename,
}: UseFileTreeEditingOptions) {
  // constraint: 欄を閉じる更新と、フォーカスを移す項目を渡す更新を、1 つの state でそろえる
  const [{ editing, focusAfterEdit }, setEdit] = useState<{
    editing?: Editing;
    focusAfterEdit?: string | undefined;
  }>({});
  // constraint: 空の木で作成を確定した後、最初の項目が木に出るまでの間。木を外さずに描き、出た項目へフォーカスを移せるようにする
  const [isAwaitingFirst, setAwaitingFirst] = useState(false);
  if (isAwaitingFirst && items.length > 0) setAwaitingFirst(false);
  const createButtons = useRef(new Map<"file" | "directory", HTMLButtonElement>());
  const editingTargetId = editing?.kind === "rename" ? editing.id : editing?.parentId;
  const editingTarget = editingTargetId === undefined ? undefined : find(items, editingTargetId);
  // constraint: 欄を開いている間に、名前を変える項目か作る場所が木から消えたら、欄を閉じる
  if (editingTargetId !== undefined && editingTarget === undefined) setEdit({});

  // constraint: 呼ぶ側が決めるまでは、別の欄を開かない。決まった後の更新が、後から開いた欄を閉じるのを防ぐ
  const [isDeciding, setDeciding] = useState(false);
  const startRename = (id: string) => !isDeciding && setEdit({ editing: { kind: "rename", id } });
  const startCreate = (kind: "file" | "directory") => {
    if (isDeciding) return;
    const parent = selected?.node.children ? selected.node : selected?.parent;
    setAwaitingFirst(false);
    setEdit({ editing: { kind, parentId: parent?.id } });
  };

  const settle = (result: FileTreeResult | undefined): string | undefined => {
    if (result !== undefined && "error" in result) return result.error;
    setEdit({ focusAfterEdit: result?.id });
    if (items.length === 0 && result !== undefined) setAwaitingFirst(true);
    return undefined;
  };

  const commit = (name: string): string | undefined | Promise<string | undefined> => {
    const outcome =
      editing?.kind === "file"
        ? onCreate?.(name, editing.parentId)
        : editing?.kind === "directory"
          ? onCreateDirectory?.(name, editing.parentId)
          : editing?.kind === "rename"
            ? onRename?.(editing.id, name)
            : undefined;
    if (!(outcome instanceof Promise)) return settle(outcome);
    setDeciding(true);
    return outcome.then(settle).finally(() => {
      setDeciding(false);
    });
  };

  const cancel = () => {
    const kind = editing?.kind;
    setEdit({});
    // constraint: 空の木で作成をやめると木が外れ、フォーカスの戻り先が無くなるので、作成を始めたボタンへ戻す
    if (items.length > 0 || kind === undefined || kind === "rename") return;
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) createButtons.current.get(kind)?.focus();
    }, 0);
  };

  const editor = ((): TreeEditor | undefined => {
    if (editing === undefined) return undefined;
    const isRename = editing.kind === "rename";
    if (editingTargetId !== undefined && editingTarget === undefined) return undefined;
    const renamed = isRename ? editingTarget?.node : undefined;
    const siblingParent = isRename ? editingTarget?.parent : editingTarget?.node;
    const siblingNodes = siblingParent === undefined ? items : (siblingParent.children ?? []);
    const initialValue = renamed?.label ?? "";
    const extension = initialValue.lastIndexOf(".");
    const content = (
      <NameField
        initialValue={initialValue}
        // constraint: 名前を変える項目と、新しく作る種類が変わったら、欄を作り直して値と誤りを消す
        key={isRename ? `rename:${editing.id}` : `${editing.kind}:${editing.parentId ?? ""}`}
        label={FIELD_LABEL[editing.kind]}
        onCancel={cancel}
        onCommit={commit}
        selectionEnd={
          renamed && !renamed.children && extension > 0 ? extension : initialValue.length
        }
        siblings={siblingNodes.filter((node) => node !== renamed).map((node) => node.label)}
      />
    );
    if (isRename) return { kind: "rename", id: editing.id, content };
    const isBranch = editing.kind === "directory";
    return {
      kind: "insert",
      parentId: editing.parentId,
      isBranch,
      icon: <FileIcon kind={isBranch ? "directory" : "file"} name="" />,
      content,
    };
  })();

  return {
    editor,
    isEditing: editing !== undefined,
    isAwaitingFirst,
    focusAfterEdit,
    createButtons,
    startRename,
    startCreate,
  };
}
