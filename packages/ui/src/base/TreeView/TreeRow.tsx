import { clsx } from "clsx";
import type {
  DragEventHandler,
  KeyboardEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref,
} from "react";

import type { TreeNode } from "./TreeView";

type TreeDensity = { isCompact: boolean; isBodyCompact: boolean };

const rowClassNameOf = ({ isCompact, isBodyCompact }: TreeDensity) =>
  clsx(
    // 折り返した項目でも、印を 1 行目にそろえ、項目の間を空ける
    "flex items-start gap-1 pr-2 transition-colors",
    isBodyCompact
      ? "min-h-6 py-0.5 pointer-coarse:min-h-11 pointer-coarse:py-3"
      : isCompact
        ? "min-h-6 py-1 pointer-coarse:min-h-11 pointer-coarse:py-3"
        : "min-h-11 py-3",
    isCompact ? "rounded-control-compact" : "rounded-control",
    isBodyCompact && "border-l-2 border-transparent forced-edge-hidden",
  );

// 階層の深さは決まった段を持たないので、字下げの幅は style で渡す
const indentOf = (level: number, isCompact: boolean) => ({
  paddingInlineStart: `${(level - 1) * 1.5 + (isCompact ? 0 : 0.5)}rem`,
});

const markClassNameOf = (isCompact: boolean) =>
  clsx("flex shrink-0 items-center", isCompact ? "h-4" : "h-5");

function Chevron({
  isBranch,
  isOpen,
  isCompact,
}: {
  isBranch: boolean;
  isOpen: boolean;
  isCompact: boolean;
}) {
  return (
    <span className={markClassNameOf(isCompact)}>
      <svg
        aria-hidden="true"
        className={clsx("transition-transform", isOpen && "rotate-90", !isBranch && "invisible")}
        height="16"
        viewBox="0 0 16 16"
        width="16"
      >
        <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </span>
  );
}

function EditorSlot({ content, slotRef }: { content: ReactNode; slotRef?: Ref<HTMLSpanElement> }) {
  return (
    <span className="min-w-0 flex-1" ref={slotRef}>
      {content}
    </span>
  );
}

type TreeRowProps = TreeDensity & {
  node: TreeNode;
  level: number;
  setSize: number;
  posInSet: number;
  isOpen: boolean;
  /** onSelect を渡した木では、選んだ項目かを示す。渡さない木では undefined にする。 */
  isSelected: boolean | undefined;
  isClickable: boolean;
  isDropTarget: boolean;
  isDraggable: boolean;
  /** 名前を変えている行の欄。渡すと、名前の代わりに描く。 */
  renaming?: { content: ReactNode };
  editorSlotRef: Ref<HTMLSpanElement>;
  shortcuts: string | undefined;
  tabIndex: 0 | -1;
  rowRef: Ref<HTMLLIElement>;
  onClick: MouseEventHandler<HTMLLIElement>;
  onKeyDown: KeyboardEventHandler<HTMLLIElement>;
  onFocus: (id: string) => void;
  onDragStart?: DragEventHandler<HTMLLIElement>;
  onDragEnd?: DragEventHandler<HTMLLIElement>;
  onDragOver?: DragEventHandler<HTMLLIElement>;
  onDrop?: DragEventHandler<HTMLLIElement>;
};

/** 木の 1 つの項目の行。字下げ、開閉の印、ラベルの印、名前を描く。 */
export function TreeRow({
  node,
  level,
  setSize,
  posInSet,
  isOpen,
  isSelected,
  isClickable,
  isDropTarget,
  isDraggable,
  renaming,
  editorSlotRef,
  shortcuts,
  tabIndex,
  rowRef,
  onClick,
  onKeyDown,
  onFocus,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  isCompact,
  isBodyCompact,
}: TreeRowProps) {
  const isBranch = node.children !== undefined;
  return (
    <li
      aria-expanded={isBranch ? isOpen : undefined}
      aria-keyshortcuts={shortcuts}
      aria-level={level}
      aria-posinset={posInSet}
      aria-selected={isSelected}
      aria-setsize={setSize}
      className={clsx(
        rowClassNameOf({ isCompact, isBodyCompact }),
        isCompact ? "focus-visible:focus-ring-inset" : "focus-visible:focus-ring",
        "aria-selected:bg-primary-surface aria-selected:forced-on-row",
        isBodyCompact ? "aria-selected:border-primary" : "aria-selected:font-bold",
        isClickable &&
          (isCompact
            ? "cursor-pointer hover:bg-pane-hover"
            : "cursor-pointer hover:bg-surface-subtle"),
        isDropTarget && "bg-primary-surface forced-on-row",
      )}
      draggable={isDraggable ? true : undefined}
      onClick={onClick}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDragStart={onDragStart}
      onDrop={onDrop}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocus(node.id);
      }}
      onKeyDown={onKeyDown}
      ref={rowRef}
      role="treeitem"
      style={indentOf(level, isCompact)}
      tabIndex={tabIndex}
    >
      <Chevron isBranch={isBranch} isCompact={isCompact} isOpen={isOpen} />
      {node.icon && <span className={markClassNameOf(isCompact)}>{node.icon(isOpen)}</span>}
      {renaming === undefined ? (
        (node.content ?? node.label)
      ) : (
        <EditorSlot content={renaming.content} slotRef={editorSlotRef} />
      )}
    </li>
  );
}

type EditorRowProps = TreeDensity & {
  level: number;
  isBranch: boolean;
  icon?: ReactNode;
  content: ReactNode;
  editorSlotRef: Ref<HTMLSpanElement>;
};

/** 名前の欄を足す行。木の項目と同じ字下げと印で描く。項目ではないので、選択とキーの操作を持たない。 */
export function EditorRow({
  level,
  isBranch,
  icon,
  content,
  editorSlotRef,
  isCompact,
  isBodyCompact,
}: EditorRowProps) {
  return (
    <li
      aria-level={level}
      className={rowClassNameOf({ isCompact, isBodyCompact })}
      role="treeitem"
      style={indentOf(level, isCompact)}
    >
      <Chevron isBranch={isBranch} isCompact={isCompact} isOpen={false} />
      {icon && <span className={markClassNameOf(isCompact)}>{icon}</span>}
      <EditorSlot content={content} slotRef={editorSlotRef} />
    </li>
  );
}
