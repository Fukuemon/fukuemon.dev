import { clsx } from "clsx";
import type {
  DragEventHandler,
  KeyboardEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref,
} from "react";

import type { TreeNode } from "./TreeView";
import styles from "./TreeView.module.css";

const INDENT_PER_LEVEL_REM = 1.5;
const ROOT_INDENT_REM = 0.5;

type TreeDensity = { isCompact: boolean; isBodyCompact: boolean };

const rowClassNameOf = ({ isCompact, isBodyCompact }: TreeDensity) =>
  clsx(styles["row"], isCompact && styles["rowCompact"], isBodyCompact && styles["rowBodyCompact"]);

// constraint: 階層の深さは決まった段を持たないので、字下げの幅は style で渡す
const indentOf = (level: number, isCompact: boolean) => ({
  paddingInlineStart: `${(level - 1) * INDENT_PER_LEVEL_REM + (isCompact ? 0 : ROOT_INDENT_REM)}rem`,
});

const markClassNameOf = (isCompact: boolean) =>
  clsx(styles["mark"], isCompact && styles["markCompact"]);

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
        className={clsx(
          styles["chevron"],
          isOpen && styles["chevronOpen"],
          !isBranch && styles["chevronHidden"],
        )}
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
    <span className={styles["editorSlot"]} ref={slotRef}>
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
  renaming?: { content: ReactNode } | undefined;
  editorSlotRef: Ref<HTMLSpanElement>;
  shortcuts: string | undefined;
  tabIndex: 0 | -1;
  rowRef: Ref<HTMLLIElement>;
  onClick: MouseEventHandler<HTMLLIElement>;
  onKeyDown: KeyboardEventHandler<HTMLLIElement>;
  onFocus: (id: string) => void;
  onDragStart?: DragEventHandler<HTMLLIElement> | undefined;
  onDragEnd?: DragEventHandler<HTMLLIElement> | undefined;
  onDragOver?: DragEventHandler<HTMLLIElement> | undefined;
  onDrop?: DragEventHandler<HTMLLIElement> | undefined;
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
        isClickable && styles["rowClickable"],
        isDropTarget && styles["rowDropTarget"],
      )}
      data-focus-ring={isCompact ? "inset" : "outer"}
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
