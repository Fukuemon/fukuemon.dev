import { useEffect, useRef, useState } from "react";

import type { ElementMark } from "../../base/element-mark";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import { CheckIcon } from "./ConsoleIcons";
import { filterEntries, LEVELS, resolveTabStopId, toggleLevel } from "./console-filter";
import { type ConsoleValue } from "./ConsoleValue";
import styles from "./ConsoleEntryList.module.css";
import { EntryRow } from "./EntryRow";

/** 末尾までの残りがこれより小さければ、末尾を見ているとみなす。拡大表示の端数を吸収する */
const BOTTOM_TOLERANCE_PX = 2;

/** コンソールの行のログレベル。絞り込みの単位で、`console` の同じ名前のメソッドに当たる。 */
export type ConsoleLevel = "debug" | "log" | "info" | "warn" | "error";

/** コンソールの 1 行。`console.*` の 1 回の呼び出しに当たる。 */
export type ConsoleEntry = {
  id: string;
  level: ConsoleLevel;
  /** 出力元の名前。Node のプロセスの名前か、プレビュー。 */
  source: string;
  /** 画面に出す時刻の文字。書式は呼ぶ側が決める。 */
  time?: string;
  args: readonly ConsoleValue[];
};

/** ConsoleEntryList の props。行は呼ぶ側が持ち、ログレベルの絞り込みの状態は ConsoleEntryList が持つ。 */
export type ConsoleEntryListProps = {
  title?: string | undefined;
  /** 起きた順に並べた行。上限と古い行の扱いは、呼ぶ側が決める。 */
  entries: readonly ConsoleEntry[];
  /** 最初に表示するログレベル。渡さないと、全てのログレベルを表示する。 */
  defaultLevels?: readonly ConsoleLevel[] | undefined;
  /** 渡すと、一覧の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /** ログレベルの絞り込みと、中身の領域の `data-testid`。中身の領域には、行と、行が無いときの知らせを出す。 */
  testIds?: { levels: string; body: string } | undefined;
  /** ログレベルの絞り込みと、中身の領域の構成要素の目印。 */
  marks?: { levels?: ElementMark | undefined; body?: ElementMark | undefined } | undefined;
};

/**
 * `console.*` の出力を、起きた順に並べたコンソール。行ごとに、ログレベルの印、時刻、値、出力元を出す。
 * 題の下のボタンで、表示するログレベルを選ぶ。配列、オブジェクト、`Error`、`Map`、`Set` は、TreeView で開いて中を見られる。
 * 高さは呼ぶ側が決める。高さを決めたときは、行の領域だけをスクロールさせる。
 * 行の領域だけをスクロールさせるときは、親を高さの決まった縦方向の flex か grid にする。
 * 高さを決めない親では、コンソールは行の数だけ伸び、行が増えてもページをスクロールしない。
 * 一番下を見ている間に行が増えると、行の領域を一番下まで送る。
 *
 * @param props - 起きた順の行と、表示の指定
 * @returns コンソールの領域の `<section>` 要素。state を省いて entries が空のときは、絞り込みのボタンと「まだログがありません。」を出し、行を描かない
 * @example
 * ```tsx
 * <ConsoleEntryList entries={[{ id: "1", level: "log", source: "server.js", args: [{ kind: "string", value: "起動した" }] }]} />
 * ```
 */
export function ConsoleEntryList({
  title = "コンソール",
  entries,
  defaultLevels = LEVELS,
  state,
  testIds,
  marks,
}: ConsoleEntryListProps) {
  const [levels, setLevels] = useState<ReadonlySet<ConsoleLevel>>(() => new Set(defaultLevels));
  const { visible, counts } = filterEntries(entries, levels);
  const toggle = (level: ConsoleLevel) => setLevels(toggleLevel(levels, level));

  const lastId = visible.at(-1)?.id;
  // 行は 1 つだけを Tab のキーで止まる箇所にする。止まっていた行が上限かフィルタで消えたときは、一番新しい行にする
  const [focusedId, setFocusedId] = useState<string | undefined>(undefined);
  const tabStopId = resolveTabStopId(visible, focusedId);
  const paneState: ToolPaneState =
    state ??
    (entries.length === 0
      ? { kind: "empty", message: "まだログがありません。" }
      : { kind: "ready" });

  // DevTools のコンソールと同じく、最初は一番下を見ている扱いにし、上へ戻したら送らない
  const rowsRef = useRef<HTMLElement>(null);
  const isAtBottom = useRef(true);
  const handleScroll = () => {
    const rows = rowsRef.current;
    if (!rows) return;
    isAtBottom.current =
      rows.scrollHeight - rows.scrollTop - rows.clientHeight < BOTTOM_TOLERANCE_PX;
  };
  // 読み込み中、エラー、空の間は行の領域が消え、行の表示に戻ると先頭から描かれる。消えている間に一番下を見ている扱いに戻し、行の表示に戻ったときに一番下へ送る
  useEffect(() => {
    const rows = rowsRef.current;
    if (!rows) {
      isAtBottom.current = true;
      return;
    }
    if (isAtBottom.current) rows.scrollTop = rows.scrollHeight;
  }, [lastId, paneState.kind]);
  const toolbar = (
    <fieldset
      aria-label="表示するログレベル"
      data-testid={testIds?.levels}
      {...marks?.levels}
      className={styles["toolbar"]}
    >
      {LEVELS.map((level) => {
        const isOn = levels.has(level);
        return (
          <button
            aria-pressed={isOn}
            className={styles["levelButton"]}
            data-focus-ring="outer"
            key={level}
            onClick={() => toggle(level)}
            type="button"
          >
            <CheckIcon isChecked={isOn} />
            {level}
            <span className={styles["count"]}>
              {counts[level]}
              <span className={styles["srOnly"]}> 件</span>
            </span>
          </button>
        );
      })}
    </fieldset>
  );
  return (
    <ToolPane
      bodyMark={marks?.body}
      bodyTestId={testIds?.body}
      state={paneState}
      title={title}
      toolbar={toolbar}
    >
      {/* 高さを呼ぶ側が決めたときは、題とボタンを残して、行の領域だけをスクロールさせる */}
      <div className={styles["body"]}>
        <section
          aria-label="ログの行"
          className={styles["rows"]}
          onScroll={handleScroll}
          ref={rowsRef}
        >
          {visible.length === 0 ? (
            <p className={styles["none"]}>選んだログレベルの行はありません。</p>
          ) : (
            <ol className={styles["list"]}>
              {visible.map((entry) => (
                <EntryRow
                  entry={entry}
                  isTabStop={entry.id === tabStopId}
                  key={entry.id}
                  onFocusRow={setFocusedId}
                />
              ))}
            </ol>
          )}
        </section>
      </div>
    </ToolPane>
  );
}
