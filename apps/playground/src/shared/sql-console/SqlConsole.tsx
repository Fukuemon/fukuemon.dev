import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { type ReactNode, type Ref, useId, useState, useSyncExternalStore } from "react";

import type { EditorStates } from "../code-editor/editor-states";
import { useEditorFocusOrigin } from "../code-editor/useEditorFocusOrigin";
import { useLayoutMode } from "../layout/useLayoutMode";
import { StateBadgeGroup, type StateBadgeItem } from "../notices/StateBadgeGroup";
import { formatResultSummary } from "./result";
import { truncatedBadgeItem } from "./ResultView";
import { SqlConsoleTabs } from "./SqlConsoleTabs";
import { sqlBadgeItems, useAnnounceStopped } from "./SqlBadges";
import { SqlInput } from "./SqlInput";
import { SqlResults } from "./SqlResults";
import { SqlRunRow } from "./SqlRunRow";
import { type SqlConsolePanes, useSqlPanes } from "./useSqlPanes";
import { type ShownResult, useSqlRun } from "./useSqlRun";
import styles from "./SqlConsole.module.css";

export type SqlConsoleProps = {
  /** 入力欄の SQL。値を持ち、保存するのは呼ぶ側である。 */
  value: string;
  onChange: (value: string) => void;
  /** 入力欄の SQL を実行する。結果は、このコンポーネントが表に出す。 */
  onRun: (sql: string) => Promise<SqlResponse>;
  running: boolean;
  status: Store<DatabaseStatus>;
  /** DB が止まったときに、止まった理由の後に出す、復帰の案内。 */
  stoppedHint?: string;
  /** 実行のボタンの文。 */
  runLabel?: string;
  /** 実行のボタンの見た目。同じ画面にほかの主のボタンがあるときは secondary にする（PRIMARY-ACTION-ONE）。 */
  runVariant?: "primary" | "secondary";
  /** 入力欄のタブに出すファイルの名前。 */
  fileName: string;
  /** 渡すと、結果の欄に、PGlite の読み込みか SQL の実行を待っていることを、この文で出す。 */
  progress?: string | undefined;
  /**
   * 渡すと、入力欄を低くし、間隔を詰め、親の高さを埋めて結果の欄だけを送る。ほかのペインと並べて置くときに使う。
   * 結果の欄は、渡しても渡さなくても compact の密度で描く。
   */
  dense?: boolean;
  /** 記事に埋め込んだときは、狭い配置のタブを枠の上に置く。`dense` のときは使わない。 */
  embedded?: boolean;
  /**
   * 狭い配置のタブ。渡さないときは、このコンポーネントが選んだタブを持ち、「入力」と「結果」だけを並べる。`dense` のときは使わない。
   * どちらでも、実行したら「結果」を選ぶ。
   */
  panes?: SqlConsolePanes;
  /** 実行のボタンへの ref。呼ぶ側が、操作の後にフォーカスをボタンへ移すために使う。 */
  runButtonRef?: Ref<HTMLButtonElement>;
  /**
   * 入力欄の元に戻す履歴とカーソルを保つ入れ物。呼ぶ側の配置が替わってこのコンポーネントを作り直しても、履歴を残すときに渡す。
   * 渡さないときは、このコンポーネントが持ち、作り直すと履歴が消える。結果の表は、どちらでも作り直すと消える。
   */
  editorStates?: EditorStates;
  /** 初期の状態に戻した回数。増えたときは、入力欄の元に戻す履歴を消す。 */
  resets?: number | undefined;
  /** 保存の状態のバッジ。状態のバッジと同じ帯に置く。 */
  saveBadges?: readonly StateBadgeItem[] | undefined;
  /** 実行のボタンの行の右端に置くもの。出入りしても、入力欄の位置が動かないようにするため、行は常にある。 */
  actions?: ReactNode;
  /**
   * 渡すと、結果の表にこの値を出し、このコンポーネントは結果を持たない。呼ぶ側の配置が替わって作り直しても、結果の表を残すときに渡す。
   * 値は、onRun が返した結果で呼ぶ側が替える。
   */
  shown?: { value: ShownResult | undefined };
  /** 渡すと、最後の実行がトランザクションを開いたままにしたときに、状態のバッジと詳細でこの文の案内を出す。 */
  transactionHint?: string;
};

/**
 * SQL の入力欄、実行のボタン、結果の表と実行計画。
 * dense のときは、入力欄と操作を上に置いたまま、結果の領域だけを送る。面はペインの面にする（apps/playground/adr/flush-panes.md）。
 * dense のときは、入力欄を面の縁まで広げ、ペインの面の中に入力欄の面を重ねない。余白は実行の行と結果にだけ取る。高さの低い画面では、結果の領域を残すため入力欄を低くする。
 * dense のときの入力欄のフォーカスの輪は、呼ぶ側のペインの包みが ::after で内側に引く。入力欄の要素や包み自身に内側の輪を引くと、エディタの背景が輪を塗るためである（packages/ui/adr/inset-focus-ring.md）。
 */
export function SqlConsole({
  value,
  onChange,
  onRun,
  running,
  status,
  stoppedHint,
  runLabel = "SQL を実行",
  runVariant = "primary",
  fileName,
  progress,
  dense = false,
  embedded = false,
  panes: givenPanes,
  runButtonRef,
  editorStates: givenStates,
  resets,
  actions,
  saveBadges,
  transactionHint,
  shown: givenShown,
}: SqlConsoleProps) {
  const database = useSyncExternalStore(status.subscribe, status.getSnapshot, status.getSnapshot);
  const hintId = useId();
  const mode = useLayoutMode();
  const { panes, rootRef, showResult } = useSqlPanes(givenPanes);
  const { shown, run } = useSqlRun({
    value,
    running,
    onRun,
    shown: givenShown,
    onRan: showResult,
  });
  // 配置が替わって入力欄を作り直しても、元に戻す履歴とカーソルを残す
  const [ownStates] = useState<EditorStates>(() => new Map());
  const editorStates = givenStates ?? ownStates;
  const focusOrigin = useEditorFocusOrigin();
  useAnnounceStopped(database, stoppedHint);
  const narrowTabs = !dense && mode !== "wide";
  const baseBadgeItems: StateBadgeItem[] = [
    ...sqlBadgeItems({
      database,
      stoppedHint,
      transactionHint: shown?.response.inTransaction === true ? transactionHint : undefined,
    }),
    ...(saveBadges ?? []),
  ];
  const lastResult =
    shown !== undefined && !("error" in shown.response) ? shown.response.results.at(-1) : undefined;
  const resultSummary =
    shown !== undefined && !("error" in shown.response)
      ? formatResultSummary(shown.response.results.length, shown.response.ms)
      : undefined;
  const resultBadgeItems: StateBadgeItem[] = [
    ...baseBadgeItems,
    ...(lastResult?.truncated ? [truncatedBadgeItem(lastResult)] : []),
  ];

  const editor = (
    <SqlInput
      badges={narrowTabs && panes.selected === "input" ? baseBadgeItems : undefined}
      fileName={fileName}
      dense={dense}
      describedBy={hintId}
      value={value}
      onChange={onChange}
      onRun={() => void run()}
      editorStates={editorStates}
      resets={resets}
    />
  );
  const runRow = (
    <SqlRunRow
      running={running}
      onRun={() => void run()}
      runButtonRef={runButtonRef}
      runLabel={runLabel}
      runVariant={runVariant}
      hintId={hintId}
      actions={
        <>
          {!narrowTabs && baseBadgeItems.length > 0 && (
            <StateBadgeGroup align="start" collapsed={false} items={baseBadgeItems} />
          )}
          {actions}
        </>
      }
    />
  );
  const results = (
    <SqlResults
      dense={dense}
      progress={progress}
      showSummary={!narrowTabs}
      showTruncatedBadge={!narrowTabs}
      shown={shown}
    />
  );

  if (dense) {
    return (
      <div className={styles["dense"]}>
        <div className={styles["denseEditor"]}>{editor}</div>
        <div className={styles["denseBody"]}>
          {runRow}
          {results}
        </div>
      </div>
    );
  }
  if (mode === "wide") {
    return (
      <div className={styles["wide"]}>
        <div className={styles["wideEditor"]} data-focus-ring="editor" {...focusOrigin}>
          {editor}
        </div>
        {runRow}
        {/* 結果は、出すものがあるときだけ、地の上のペインの面に置く（apps/playground/adr/flush-panes.md） */}
        {(progress !== undefined || shown !== undefined) && (
          <div className={styles["results"]}>{results}</div>
        )}
      </div>
    );
  }
  return (
    <SqlConsoleTabs
      input={
        <>
          <div className={styles["narrowEditor"]} data-focus-ring="editor" {...focusOrigin}>
            {editor}
          </div>
          {runRow}
        </>
      }
      resultBadges={panes.selected === "result" ? resultBadgeItems : []}
      resultSummary={resultSummary}
      results={results}
      panes={panes}
      mode={mode}
      embedded={embedded}
      rootRef={rootRef}
    />
  );
}
