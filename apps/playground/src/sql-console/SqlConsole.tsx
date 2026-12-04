import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { Button, EditorFrame, HelpButton, Loading, Notice, PaneTabs } from "@fukuemon/ui";
import { type ReactNode, type Ref, useId, useState, useSyncExternalStore } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/icons";
import { useLayoutMode } from "../layout/useLayoutMode";
import type { EditorStates } from "../code-editor/editor-states";
import { useEditorFocusOrigin } from "../code-editor/useEditorFocusOrigin";
import { usePaneFocus } from "../layout/usePaneFocus";
import { DenseContext } from "./density";
import { ResultView } from "./ResultView";
import { SqlEditor } from "./SqlEditor";

const SQL_HINT =
  "Ctrl か ⌘ と Enter でも実行します。Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。";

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
  progress?: string;
  /**
   * 渡すと、入力欄を低くし、間隔と字を詰め、親の高さを埋めて結果の欄だけを送る。ほかのペインと並べて置くときに使う。
   * 配置は呼ぶ側のペインが決めるので、狭い配置でも入力と結果のタブに分けない。
   */
  dense?: boolean;
  /** 記事に埋め込んだときは、狭い配置のタブを枠の上に置く。`dense` のときは使わない。 */
  embedded?: boolean;
  /** 実行のボタンへの ref。呼ぶ側が、操作の後にフォーカスをボタンへ移すために使う。 */
  runButtonRef?: Ref<HTMLButtonElement>;
  /**
   * 入力欄の元に戻す履歴とカーソルを保つ入れ物。呼ぶ側の配置が替わってこのコンポーネントを作り直しても、履歴を残すときに渡す。
   * 渡さないときは、このコンポーネントが持ち、作り直すと履歴が消える。結果の表は、どちらでも作り直すと消える。
   */
  editorStates?: EditorStates;
  /** 初期の状態に戻した回数。増えたときは、入力欄の元に戻す履歴を消す。 */
  resets?: number;
  /** 実行のボタンの行の右端に置くもの。出入りしても、入力欄の位置が動かないようにするため、行は常にある。 */
  actions?: ReactNode;
  /** 渡すと、最後の実行がトランザクションを開いたままにしたときに、結果の上にこの文の案内を出す。 */
  transactionHint?: string;
};

/** SQL の入力欄、実行のボタン、結果の表と実行計画。 */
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
  runButtonRef,
  editorStates: givenStates,
  resets,
  actions,
  transactionHint,
}: SqlConsoleProps) {
  const file = { id: fileName, label: fileName };
  const database = useSyncExternalStore(status.subscribe, status.getSnapshot);
  const hintId = useId();
  const [shown, setShown] = useState<{ id: number; response: SqlResponse }>();
  const mode = useLayoutMode();
  const [pane, setPane] = useState<"input" | "result">("input");
  const { rootRef, focusSelectedTab } = usePaneFocus();
  // 配置が替わって入力欄を作り直しても、元に戻す履歴とカーソルを残す
  const [ownStates] = useState<EditorStates>(() => new Map());
  const editorStates = givenStates ?? ownStates;

  const run = async () => {
    if (running) return;
    const response = await onRun(value);
    setShown((previous) => ({ id: (previous?.id ?? 0) + 1, response }));
    setPane("result");
    focusSelectedTab();
  };

  const density = dense ? "compact" : "default";
  const gap = dense ? "gap-2" : "gap-4";
  const focusOrigin = useEditorFocusOrigin();
  const editor = (
    <EditorFrame
      files={[file]}
      minBodyHeight={dense ? "none" : "default"}
      onSelect={() => {}}
      actions={
        <HelpButton density="compact" label="SQL の入力欄の操作のヘルプ">
          {SQL_HINT}
        </HelpButton>
      }
      selectedId={file.id}
      bodyTestId="playground-code-sql-input"
      title="SQL"
    >
      {() => (
        <SqlEditor
          describedBy={hintId}
          onChange={onChange}
          onRun={() => void run()}
          editorStates={editorStates}
          resets={resets}
          value={value}
        />
      )}
    </EditorFrame>
  );
  const runRow = (
    <div className="flex shrink-0 flex-wrap items-center gap-3">
      <Button
        data-testid="playground-code-sql-run"
        isLoading={running}
        onClick={() => void run()}
        ref={runButtonRef}
        size="XS"
        variant={runVariant}
      >
        {runLabel}
      </Button>
      {/* 操作の説明は画面に常に出さず、入力欄のタブの帯の ? で開く。読み上げでは、入力欄の説明として常に伝える */}
      <span className="sr-only" id={hintId}>
        {SQL_HINT}
      </span>
      {actions}
    </div>
  );
  const results = (
    <section
      aria-label="実行の結果"
      data-testid="playground-code-sql-result"
      className={`flex min-w-0 flex-col ${gap} ${dense ? "min-h-0 flex-1 overflow-y-auto scroll-fade-pane" : ""}`}
    >
      {progress !== undefined && <Loading density={density} label={progress} />}
      {database.kind === "stopped" && (
        <Notice density={density} isAlert title="DB が止まりました" tone="danger">
          {database.reason}。{stoppedHint}
        </Notice>
      )}
      {transactionHint !== undefined && shown?.response.inTransaction === true && (
        <Notice density={density} title="トランザクションを開いています">
          {transactionHint}
        </Notice>
      )}
      {shown && <ResultView key={shown.id} response={shown.response} />}
    </section>
  );

  if (dense) {
    return (
      <DenseContext value>
        {/*
          入力欄と操作を上に置いたまま、結果の領域だけを送る。面はペインの面にする（apps/playground/adr/0011-flush-panes.md）。
          入力欄は面の縁まで広げ、ペインの面の中に入力欄の面を重ねない。余白は実行の行と結果にだけ取る。高さの低い画面では、結果の領域を残すため入力欄を低くする。
          入力欄のフォーカスの輪は、呼ぶ側のペインの包みが ::after で内側に引く。入力欄の要素や包み自身に内側の輪を引くと、エディタの背景が輪を塗るためである（packages/ui/adr/0007-inset-focus-ring.md）。
        */}
        <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface-pane">
          <div className="grid h-40 min-h-0 shrink-0 short:h-32">{editor}</div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 py-2">
            {runRow}
            {results}
          </div>
        </div>
      </DenseContext>
    );
  }
  if (mode === "wide") {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <div
          className="grid h-96 min-h-0 data-[editor-focus=keyboard]:has-[.cm-focused]:focus-ring"
          {...focusOrigin}
        >
          {editor}
        </div>
        {runRow}
        {/* 結果は、出すものがあるときだけ、地の上のペインの面に置く（apps/playground/adr/0011-flush-panes.md） */}
        {(progress !== undefined || database.kind === "stopped" || shown !== undefined) && (
          <div className="min-w-0 bg-surface-pane p-3">{results}</div>
        )}
      </div>
    );
  }
  return (
    <div className="min-h-0 min-w-0 flex-1" ref={rootRef}>
      <PaneTabs
        items={[
          {
            id: "input",
            label: "入力",
            icon: EDITOR_ICON,
            content: (
              <div className="flex min-h-0 flex-1 flex-col gap-3 bg-surface-pane p-2">
                <div
                  className="grid min-h-0 flex-1 data-[editor-focus=keyboard]:has-[.cm-focused]:focus-ring"
                  {...focusOrigin}
                >
                  {editor}
                </div>
                {runRow}
              </div>
            ),
          },
          {
            id: "result",
            label: "結果",
            icon: RESULT_ICON,
            content: (
              <div className="min-h-0 flex-1 overflow-auto bg-surface-pane p-2 scroll-fade-pane">
                {results}
              </div>
            ),
          },
        ]}
        label="ペイン"
        onSelect={(id) => setPane(id === "result" ? "result" : "input")}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={pane}
      />
    </div>
  );
}
