import { type KeyboardEvent, useEffect, useRef } from "react";

import type { TreeViewProps } from "./TreeView";
import { findTypeAheadMatch, type VisibleNode } from "./tree-nodes";

/** 文字を続けて打つ間の区切り。この間が空くと、打った文字を忘れる。 */
const TYPEAHEAD_RESET_MS = 500;

type UseTreeKeyboardOptions = Pick<
  TreeViewProps,
  "onSelect" | "onRequestRename" | "onRequestDelete" | "onEdge"
> & {
  visible: readonly VisibleNode[];
  expanded: ReadonlySet<string>;
  focus: (id: string | undefined) => void;
  setOpen: (id: string, isOpen: boolean) => void;
  isFromEditor: (event: { target: EventTarget }) => boolean;
  /** キー操作の始めに呼ぶ。欄を閉じた後に項目へ追従する待ちを止める。 */
  onKeyActivity: () => void;
};

/** APG の Tree View のキーボード操作と、タイプアヘッドを、項目の onKeyDown に渡す関数にする。 */
export function useTreeKeyboard({
  visible,
  expanded,
  onSelect,
  onRequestRename,
  onRequestDelete,
  onEdge,
  focus,
  setOpen,
  isFromEditor,
  onKeyActivity,
}: UseTreeKeyboardOptions) {
  const typed = useRef({ text: "", timer: 0 });

  useEffect(() => {
    const current = typed.current;
    return () => window.clearTimeout(current.timer);
  }, []);

  const typeAhead = (char: string, index: number) => {
    const state = typed.current;
    window.clearTimeout(state.timer);
    state.text += char.toLowerCase();
    state.timer = window.setTimeout(() => {
      state.text = "";
    }, TYPEAHEAD_RESET_MS);
    focus(findTypeAheadMatch(visible, state.text, index));
  };

  return (event: KeyboardEvent<HTMLLIElement>, index: number) => {
    if (isFromEditor(event)) return;
    onKeyActivity();
    const current = visible[index];
    if (!current) return;
    const { node } = current;
    const isBranch = node.children !== undefined;
    const isOpen = expanded.has(node.id);
    const toggle = () => {
      if (isBranch) setOpen(node.id, !isOpen);
    };
    const keys: Record<string, () => void> = {
      ArrowDown: () =>
        index === visible.length - 1 ? onEdge?.("ArrowDown") : focus(visible[index + 1]?.node.id),
      ArrowUp: () => (index === 0 ? onEdge?.("ArrowUp") : focus(visible[index - 1]?.node.id)),
      Home: () => focus(visible[0]?.node.id),
      End: () => focus(visible.at(-1)?.node.id),
      ArrowRight: () => {
        if (!isBranch) return;
        if (isOpen) focus(node.children?.[0]?.id);
        else setOpen(node.id, true);
      },
      ArrowLeft: () => {
        if (isBranch && isOpen) setOpen(node.id, false);
        else if (current.parentId === undefined) onEdge?.("ArrowLeft");
        else focus(current.parentId);
      },
      Enter: () => (onSelect ? onSelect(node.id) : toggle()),
      ...(!onSelect && { " ": toggle }),
      F2: () => onRequestRename?.(node.id),
      Delete: () => onRequestDelete?.(node.id),
    };
    const isChar = event.key.length === 1 && event.key !== " ";
    if (isChar && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      typeAhead(event.key, index);
      return;
    }
    typed.current.text = "";
    if (event.key === "F2" && !onRequestRename) return;
    if (event.key === "Delete" && !onRequestDelete) return;
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
}
