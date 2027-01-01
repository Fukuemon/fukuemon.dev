import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { SplitPane } from "@fukuemon/ui";
import {
  type ReactNode,
  type Ref,
  useContext,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { EditorStates } from "../code-editor/editor-states";
import { useEditorFocusOrigin } from "../code-editor/useEditorFocusOrigin";
import { useKeyBarRun } from "../key-bar/key-bar-store";
import { isDatabaseUnavailable } from "./database-access.logic";
import type { Takeover } from "./takeover.adapter";
import { useTakeoverState } from "./useTakeover";
import { EmbeddedFrameContext } from "../layout/embedded-frame";
import { useTyping } from "../layout/typing";
import { useLayoutMode } from "../layout/useLayoutMode";
import { formatResultSummary, formatTruncatedSummary } from "./result/result";
import { SqlConsoleTabs } from "./SqlConsoleTabs";
import { SqlInput } from "./input/SqlInput";
import { SqlResults } from "./result/SqlResults";
import { SqlHelpButton, SqlRunHint, SqlRunRow } from "./input/SqlRunRow";
import { type SqlTabBand, useTypingFit } from "./useTypingFit";
import { type SqlConsolePanes, useSqlPanes } from "./useSqlPanes";
import { type ShownResult, useSqlRun } from "./useSqlRun";
import styles from "./SqlConsole.module.css";

/** SqlConsole の外に置いた実行のボタンが呼ぶ操作。 */
export type SqlConsoleHandle = {
  /** 入力欄の実行のキーと同じく、入力欄の SQL を実行して「結果」を選ぶ。 */
  run: () => void;
};

/** SqlConsole の props。SQL の値と実行は呼ぶ側が持つ。 */
export type SqlConsoleProps = {
  /** 入力欄の SQL。値を持ち、保存するのは呼ぶ側である。 */
  value: string;
  onChange: (value: string) => void;
  /** 入力欄の SQL を実行する。結果は、このコンポーネントが表に出す。実行しなかったときは undefined を返す。 */
  onRun: (sql: string) => Promise<SqlResponse | undefined>;
  running: boolean;
  status: Store<DatabaseStatus>;
  /** 別のタブが DB を使っている間、結果の欄に出す「このタブで使う」。 */
  takeover?: Takeover | undefined;
  /** DB が止まっている間、結果の欄に出す復帰の案内。 */
  stoppedHint?: string;
  /** 実行のボタンの文。実行する前の案内にも出すので、ボタンを外に置くときは、そのボタンの名前を渡す。 */
  runLabel?: string;
  /** 実行のボタンの見た目。同じ画面にほかの主のボタンがあるときは secondary にする（PRIMARY-ACTION-ONE）。 */
  runVariant?: "primary" | "secondary";
  /**
   * 入力欄のタブに出すファイルの名前。渡さないときは、タブの帯を作らず、「?」を実行のボタンの行の右端に置いて上に開く。
   * 省くのは `dense` で実行のボタンの行を出すときである。
   */
  fileName?: string;
  /** 渡すと、結果の欄に、PGlite の読み込みか SQL の実行を待っていることを、この文で出す。 */
  progress?: string | undefined;
  /**
   * 渡すと、入力欄を低くし、間隔を詰め、親の高さを埋めて結果の欄だけを送る。ほかのペインと並べて置くときに使う。
   * 結果の欄は、渡しても渡さなくても compact の密度で描く。
   */
  dense?: boolean;
  /**
   * `dense` のとき、親の高さが低いと結果の欄に件数の行、表の見出し、2 行が入るように、入力欄を縮めるか、入力欄と実行の行の右に結果を並べる。
   * 記事に埋め込んだときは使わない。
   */
  fitLowPane?: boolean;
  /** 記事に埋め込んだときは、狭い配置のタブを枠の上に置く。`dense` のときは使わない。 */
  embedded?: boolean;
  /**
   * 狭い配置のタブ。渡さないときは、このコンポーネントが選んだタブを持ち、「エディタ」と「結果」だけを並べる。`dense` のときは使わない。
   * どちらでも、実行したら「結果」を選ぶ。
   */
  panes?: SqlConsolePanes;
  /** 入力欄のタブの帯の「?」の左に置く操作。 */
  inputActions?: ReactNode;
  /** false にすると、実行のボタンの行を出さない。呼ぶ側が別の場所にボタンを置き、handleRef で実行する。 */
  runButton?: boolean;
  handleRef?: Ref<SqlConsoleHandle>;
  /** 実行のボタンへの ref。呼ぶ側が、操作の後にフォーカスをボタンへ移すために使う。 */
  runButtonRef?: Ref<HTMLButtonElement>;
  /** 入力欄の上にあるタブの帯。`dense` の単独の画面の入力中に、高さが足りないと隠す。 */
  tabBand?: SqlTabBand | undefined;
  /**
   * 入力欄の元に戻す履歴とカーソルを保つ入れ物。呼ぶ側の配置が替わってこのコンポーネントを作り直しても、履歴を残すときに渡す。
   * 渡さないときは、このコンポーネントが持ち、作り直すと履歴が消える。結果の表は、どちらでも作り直すと消える。
   */
  editorStates?: EditorStates;
  /** 初期の状態に戻した回数。増えたときは、入力欄の元に戻す履歴を消す。 */
  resets?: number | undefined;
  /** 確認を出さない戻しの確定待ちの間は true である。入力欄は、元の SQL と元に戻す履歴を別に保つ。 */
  pending?: boolean | undefined;
  /** 確認を出さない戻しの確定に成功した回数。pending が false になったときに、確定か取り消しかを見分ける。 */
  commits?: number | undefined;
  /** 狭い配置で、タブの並びの直上に置く帯。`dense` のときは使わない。 */
  footer?: ReactNode;
  /** 実行のボタンの行の右端に置くもの。出入りしても、入力欄の位置が動かないようにするため、行は常にある。 */
  actions?: ReactNode;
  /**
   * 渡すと、結果の表にこの値を出し、このコンポーネントは結果を持たない。呼ぶ側の配置が替わって作り直しても、結果の表を残すときに渡す。
   * 値は、onRun が返した結果で呼ぶ側が替える。
   */
  shown?: { value: ShownResult | undefined };
  /** true のときは、狭い配置の「結果」のタブの見出しの帯に、件数と時間などの文を出さない。帯の高さは残る。 */
  summaryHidden?: boolean;
  /** 渡すと、狭い配置の「結果」のタブに、結果の欄の代わりにこの戻り値を置く。 */
  renderNarrowResults?: (results: ReactNode) => ReactNode;
  /** true のときは、幅と高さにかかわらず狭い配置にし、タブの帯を出さない。ペインは呼ぶ側が切り替える。 */
  controlled?: boolean;
  /** true のときは、幅と高さにかかわらず、広い配置の上下の並びにする。件数と時間は結果の欄の上に出す。 */
  stacked?: boolean;
  /**
   * 広い配置の下の領域を組み立てる。渡すと、結果の欄は見出しを描かず、件数と時間などの文を引数で受け取る。
   * 渡さないときは、見出しを含む結果の欄をそのまま置く。`dense` のときは使わない。
   */
  renderWideResults?: (parts: {
    results: ReactNode;
    resultSummary: string | undefined;
    truncatedSummary: string | undefined;
  }) => ReactNode;
};

/**
 * SQL の入力欄、実行のボタン、結果の表と実行計画。
 * 広い配置（`dense` でないとき）は、入力欄と実行の行を上、結果を下に置き、境界を動かして高さを変える。親の高さを埋めるので、呼ぶ側が高さを与える。
 * dense のときは、入力欄と操作を上に置いたまま、結果の領域だけを送る。面はペインの面にする（apps/playground/adr/flush-panes.md）。
 * dense のときは、入力欄を面の縁まで広げ、ペインの面の中に入力欄の面を重ねない。余白は実行の行と結果にだけ取る。高さの低い画面では、結果の領域を残すため入力欄を低くする。`fileName` を渡さず「?」を実行の行に置くときは、高さが足りないと入力欄が 48px まで縮む。
 * dense のときの入力欄のフォーカスの輪は、呼ぶ側のペインの包みが ::after で内側に引く。入力欄の要素や包み自身に内側の輪を引くと、エディタの背景が輪を塗るためである（packages/ui/adr/inset-focus-ring.md）。
 */
export function SqlConsole({
  value,
  onChange,
  onRun,
  running,
  status,
  takeover,
  stoppedHint,
  runLabel = "SQL を実行",
  runVariant = "primary",
  fileName,
  progress,
  dense = false,
  fitLowPane = false,
  embedded = false,
  panes: givenPanes,
  inputActions,
  runButton = true,
  handleRef,
  runButtonRef,
  tabBand,
  editorStates: givenStates,
  resets,
  pending,
  commits,
  actions,
  footer,
  shown: givenShown,
  renderWideResults,
  renderNarrowResults,
  summaryHidden = false,
  controlled = false,
  stacked = false,
}: SqlConsoleProps) {
  const database = useSyncExternalStore(status.subscribe, status.getSnapshot, status.getSnapshot);
  const taking = useTakeoverState(takeover);
  const hintId = useId();
  const layout = useLayoutMode();
  const { typing, hideFileTabs } = useTyping();
  const embeddedFrame = useContext(EmbeddedFrameContext);
  const denseRef = useRef<HTMLDivElement>(null);
  const runRowHidden = useTypingFit(
    denseRef,
    dense && runButton && typing && !embeddedFrame,
    tabBand,
  );
  const bare = fileName === undefined;
  const mode = stacked ? "wide" : controlled && layout === "wide" ? "narrow" : layout;
  const { panes, rootRef, showResult } = useSqlPanes(givenPanes);
  const { shown, run } = useSqlRun({
    value,
    running,
    onRun,
    shown: givenShown,
    onRan: showResult,
    status,
  });
  useImperativeHandle(handleRef, () => ({ run: () => void run() }));
  useKeyBarRun("sql", { run: () => void run(), disabled: false, loading: running });
  // 配置が替わって入力欄を作り直しても、元に戻す履歴とカーソルを残す
  const [ownStates] = useState<EditorStates>(() => new Map());
  const editorStates = givenStates ?? ownStates;
  const focusOrigin = useEditorFocusOrigin();
  const narrowTabs = !dense && mode !== "wide";
  const lastResult =
    shown !== undefined && !("error" in shown.response) ? shown.response.results.at(-1) : undefined;
  const resultSummary =
    shown !== undefined && !("error" in shown.response)
      ? formatResultSummary(shown.response.results.length, shown.response.ms)
      : undefined;
  const truncatedSummary = lastResult?.truncated
    ? formatTruncatedSummary(lastResult.rows.length, lastResult.totalRows)
    : undefined;

  const editor = (
    <SqlInput
      fileName={fileName}
      dense={dense || controlled || mode === "wide"}
      describedBy={hintId}
      value={value}
      onChange={onChange}
      onRun={() => void run()}
      editorStates={editorStates}
      resets={resets}
      pending={pending}
      commits={commits}
      actions={inputActions}
    />
  );
  const runRow = runButton ? (
    <SqlRunRow
      running={running}
      onRun={() => void run()}
      runButtonRef={runButtonRef}
      runLabel={runLabel}
      runVariant={runVariant}
      hidden={runRowHidden}
      hintId={hintId}
      actions={actions}
      {...(bare && !hideFileTabs && { help: <SqlHelpButton placement="top" /> })}
    />
  ) : (
    <SqlRunHint id={hintId} />
  );
  const results = (
    <SqlResults
      dense={dense || mode === "wide"}
      progress={progress}
      runLabel={runLabel}
      showSummary={stacked || (!narrowTabs && !(mode === "wide" && renderWideResults))}
      stopped={database.kind === "stopped" ? stoppedHint : undefined}
      inUse={isDatabaseUnavailable(database)}
      database={database}
      takeover={takeover && { phase: taking.phase, onTake: () => void takeover.take() }}
      shown={shown}
    />
  );

  if (dense) {
    const consoleElement = (
      <div className={styles["dense"]} ref={denseRef}>
        <div
          className={
            bare && !hideFileTabs
              ? `${styles["denseEditor"]} ${styles["bare"]}`
              : styles["denseEditor"]
          }
        >
          {editor}
        </div>
        <div
          className={
            runRowHidden ? `${styles["denseBody"]} ${styles["runRowHidden"]}` : styles["denseBody"]
          }
        >
          {runRow}
          {results}
        </div>
      </div>
    );
    return fitLowPane && !embeddedFrame ? (
      <div className={styles["paneBox"]}>{consoleElement}</div>
    ) : (
      consoleElement
    );
  }
  if (mode === "wide") {
    const pane = <div className={styles["results"]}>{results}</div>;
    return (
      <div className={styles["wide"]}>
        <SplitPane
          defaultSize={45}
          label="エディタと結果の高さ"
          orientation="vertical"
          primary={
            <div className={styles["wideInput"]}>
              <div className={styles["wideEditor"]} data-focus-ring="editor" {...focusOrigin}>
                {editor}
              </div>
              {runButton ? <div className={styles["wideRunRow"]}>{runRow}</div> : runRow}
            </div>
          }
          secondary={
            renderWideResults?.({ results: pane, resultSummary, truncatedSummary }) ?? pane
          }
        />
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
      footer={footer}
      resultSummary={resultSummary}
      truncatedSummary={truncatedSummary}
      summaryHidden={summaryHidden}
      results={renderNarrowResults ? renderNarrowResults(results) : results}
      controlled={controlled}
      panes={panes}
      mode={mode}
      embedded={embedded}
      rootRef={rootRef}
    />
  );
}
