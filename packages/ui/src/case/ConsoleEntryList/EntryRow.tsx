import { clsx } from "clsx";
import { type KeyboardEvent, useRef } from "react";

import { TreeView } from "../../base/TreeView/TreeView";
import type { ConsoleEntry, ConsoleLevel } from "./ConsoleEntryList";
import { LevelIcon } from "./ConsoleIcons";
import { isExpandable, preview, toTreeNode } from "./consoleValue";

const ROW_CLASS_NAME: Record<ConsoleLevel, string> = {
  debug: "border-transparent forced-edge-hidden",
  log: "border-transparent forced-edge-hidden",
  info: "border-transparent forced-edge-hidden",
  warn: "border-warning bg-warning-surface",
  error: "border-danger bg-danger-surface",
};

type RowMove = "previous" | "next" | "first" | "last";

const treeItems = (tree: Element | undefined) => [
  ...(tree?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []),
];

type EntryRowProps = {
  entry: ConsoleEntry;
  /** Tab のキーで止まる行か。一覧の中で 1 つの行だけを止まる箇所にする。 */
  isTabStop: boolean;
  /** 行の中にフォーカスが入ったときに、行の id で呼ぶ。 */
  onFocusRow: (id: string) => void;
};

/**
 * コンソールの 1 行。行を 1 つのフォーカスの止まる箇所にし、行の中の値の木へは矢印のキーで入る。
 * 行で右の矢印か Enter を押すと、最初の木の最初の項目へ移る。木の根で左の矢印を押すと、行へ戻る。
 * 木の最初の項目で上の矢印を押すと、前の木の最後の項目か、前の木が無ければ行へ移る。最後の項目で下の矢印を押すと、次の木の最初の項目か、次の木が無ければ次の行へ移る。
 */
export function EntryRow({ entry, isTabStop, onFocusRow }: EntryRowProps) {
  const element = useRef<HTMLLIElement>(null);
  // ツリーの項目は文字の上に余白を持つので、値がツリーで始まる行は、印と時刻をその 1 行目にそろえる
  const startsWithTree = entry.args[0] !== undefined && isExpandable(entry.args[0]);
  const treesInRow = () => [...(element.current?.querySelectorAll('[role="tree"]') ?? [])];
  const enterTree = (tree: Element | undefined, at: "first" | "last") => {
    const items = treeItems(tree);
    (at === "first" ? items[0] : items.at(-1))?.focus();
  };
  const moveFocus = (to: RowMove) => {
    const row = element.current;
    const list = row?.parentElement;
    const target = {
      previous: row?.previousElementSibling,
      next: row?.nextElementSibling,
      first: list?.firstElementChild,
      last: list?.lastElementChild,
    }[to];
    if (target instanceof HTMLElement) target.focus();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    // 木の項目から上がってきたキーは、木が扱う
    if (event.target !== event.currentTarget) return;
    const keys: Record<string, () => void> = {
      ArrowUp: () => moveFocus("previous"),
      ArrowDown: () => moveFocus("next"),
      Home: () => moveFocus("first"),
      End: () => moveFocus("last"),
      ArrowRight: () => enterTree(treesInRow()[0], "first"),
      Enter: () => enterTree(treesInRow()[0], "first"),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
  // constraint: React Compiler 1.0.0 は、描画の中で木の番号を `++` で数えると行をコンパイルせず、木ごとに関数を作ると値の木をメモ化しないので、端に着いた木はフォーカスのある項目から DOM で探す(2026-11-15 に #98 で React Compiler 1.0.0 のビルドの出力を見て確認)
  const handleEdge = (key: "ArrowUp" | "ArrowDown" | "ArrowLeft") => {
    const trees = treesInRow();
    // TreeView は、キーを押した項目にフォーカスがあるうちに onEdge を呼ぶ
    const treeIndex = trees.findIndex((tree) => tree.contains(document.activeElement));
    if (key === "ArrowDown") {
      if (trees[treeIndex + 1]) enterTree(trees[treeIndex + 1], "first");
      else moveFocus("next");
    } else if (key === "ArrowUp" && trees[treeIndex - 1]) {
      enterTree(trees[treeIndex - 1], "last");
    } else {
      element.current?.focus();
    }
  };
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- 行を移る一覧の行は、矢印のキーで前後の行と行の中の木へ移る (context/conventions.md)
    <li
      className={clsx(
        "flex gap-2 border-b border-l-2 border-b-border py-0.5 pr-4 pl-3.5 last:border-b-0 focus-visible:focus-ring-inset",
        ROW_CLASS_NAME[entry.level],
      )}
      onFocus={() => onFocusRow(entry.id)}
      onKeyDown={handleKeyDown}
      ref={element}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 行を移る一覧は、1 つの行だけを Tab のキーの順に入れる (context/conventions.md)
      tabIndex={isTabStop ? 0 : -1}
    >
      <span className={clsx("flex h-4 items-center", startsWithTree && "mt-1")}>
        <LevelIcon level={entry.level} />
      </span>
      <span className="sr-only">{entry.level}</span>
      {/* 時刻は印の右の固定幅の列に置き、行をまたいで縦にそろえる。HH:MM:SS.mmm の 12 字が収まる幅にし、長い書式では列を広げる */}
      {entry.time !== undefined && (
        <span
          className={clsx(
            "flex h-4 min-w-22 shrink-0 items-center text-compact text-text-secondary tabular-nums",
            startsWithTree && "mt-1",
          )}
        >
          {entry.time}
        </span>
      )}
      {/* 狭い幅では、出力元を値の下へ折り返し、値の幅を空ける */}
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-4">
        <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-start gap-x-2 gap-y-1 font-mono text-compact text-text">
          {entry.args.map((arg, index) =>
            isExpandable(arg) ? (
              // oxlint-disable-next-line react/no-array-index-key -- 同じ値の引数が並ぶことがあり、並びも変わらない (context/conventions.md)
              <div className="w-full" key={index}>
                <TreeView
                  density="compact"
                  items={[toTreeNode(arg, `${entry.id}/${index}`)]}
                  isTabStop={false}
                  label="ログの値"
                  onEdge={handleEdge}
                />
              </div>
            ) : (
              // oxlint-disable-next-line react/no-array-index-key -- 同じ値の引数が並ぶことがあり、並びも変わらない (context/conventions.md)
              <span className="wrap-anywhere whitespace-pre-wrap" key={index}>
                {preview(arg)}
              </span>
            ),
          )}
        </div>
        <span
          className={clsx(
            "ml-auto flex h-4 shrink-0 items-center text-compact text-text-secondary",
            startsWithTree && "mt-1",
          )}
        >
          {entry.source}
        </span>
      </div>
    </li>
  );
}
