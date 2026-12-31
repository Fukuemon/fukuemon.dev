import {
  EditorFrame,
  HelpButton,
  type LiveAnnouncement,
  LiveRegion,
  PlaceholderLines,
} from "@fukuemon/ui";
import {
  type ReactNode,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { CarriedFocusContext, createCarriedFocus } from "../../../shared/code-editor/carried-focus";
import { EditorStatesContext } from "../../../shared/code-editor/editor-states";
import { useKeyBarShown } from "../../../shared/key-bar/key-bar-store";
import { useTyping } from "../../../shared/layout/typing";

import { SaveButton } from "../../../shared/page-header/SaveButton";
import type { DiffReport } from "../../../shared/code-editor/line-diff-extension";
import { Breadcrumbs } from "./Breadcrumbs.view";
import { DiffButton } from "./DiffButton.view";
import { DiffList } from "./DiffList.view";
import { countSentence } from "./diff-text.logic";
import {
  runtimeKey,
  usePendingResetState,
  useRuntime,
  useSelection,
  useSqlEditorHistory,
} from "../state/useRuntimeContext";
import { useProjectSave } from "../state/useProjectSave";
import { useEditorStatus } from "../state/useEditorStatus";
import { FileEditor } from "./FileEditor.container";
import { shownFiles } from "../state/selection.logic";
import { nameOf } from "../state/tree.logic";
import styles from "./EditorPane.module.css";

/** 読み込みを待つ間の、エディタ。 */
export const editorFallback = (
  <EditorFrame
    files={[]}
    onSelect={() => undefined}
    state={{ kind: "pending", content: <PlaceholderLines count={8} /> }}
  >
    {() => null}
  </EditorFrame>
);

const EDITOR_HINT =
  "Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。候補が出ているときの Esc は、候補を閉じるだけです。";

const PENDING_KEY = "pending";

function deletePendingStates(states: Map<string, unknown> | undefined): void {
  if (!states) return;
  for (const key of states.keys()) {
    if (key.startsWith(`${PENDING_KEY}:`)) states.delete(key);
  }
}

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/**
 * エディタのペイン。開いたファイルをタブで並べ、選んだファイルを実行環境から読んで編集させる。
 * breadcrumbs を渡すと、エディタの上にファイルのパスを出す。filesButton は、タブの帯の左に置く。saveButton を false にすると「保存」を置かない。
 */
export function EditorPane({
  breadcrumbs = false,
  filesButton,
  saveButton = true,
  minBodyHeight = "default",
}: {
  breadcrumbs?: boolean;
  filesButton?: ReactNode;
  saveButton?: boolean;
  /** "none" にすると、本体の高さの下限を外す。breadcrumbs を渡すときは、値にかかわらず外す。 */
  minBodyHeight?: "default" | "none";
}) {
  const { project, embedded, runtime, files, editorFiles, start } = useRuntime({
    keepsInput: true,
  });
  const { resets } = useSqlEditorHistory();
  const { hideFileTabs } = useTyping();
  const { selection, dispatch } = useSelection();
  const status = useEditorStatus();
  const tree = files?.tree ?? noTree;
  const entries = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const { openFiles, activeFile } = shownFiles(selection, entries);
  const hintId = useId();
  const save = useProjectSave();
  const keyBarShown = useKeyBarShown();
  const saveShown = saveButton && !keyBarShown && save !== undefined && !save.hidden;
  const editable = editorFiles !== undefined;
  // constraint: 記事の枠では、起動や再起動の前後でエディタを作り直さず、初期の状態に戻したときだけ作り直す。変換中の文字とフォーカスを保つためである
  const pending = usePendingResetState();
  const realKey = embedded ? `reset:${resets}` : runtimeKey(runtime);
  const editorKey = pending.active ? PENDING_KEY : realKey;
  const onInteract = !pending.active && embedded && start ? () => void start() : undefined;
  const editorStates = use(EditorStatesContext);
  const pendingSince = useRef<number>(undefined);
  // constraint: 確定待ちの始まりと終わり、配置の切り替えでエディタを作り直すので、フォーカスを次のエディタに引き継ぐ
  const [ownCarriedFocus] = useState(createCarriedFocus);
  const carriedFocus = use(CarriedFocusContext) ?? ownCarriedFocus;
  const committedPaths = useRef<ReadonlySet<string>>(new Set());
  // constraint: 子の CodeEditor はパッシブな Effect でエディタを作るので、その前のレイアウトの Effect で履歴を移す
  useLayoutEffect(() => {
    if (pending.active) {
      if (pendingSince.current !== undefined) return;
      pendingSince.current = pending.commits;
      deletePendingStates(editorStates);
      return;
    }
    if (pendingSince.current === undefined) return;
    const committed = pending.commits !== pendingSince.current;
    pendingSince.current = undefined;
    const carried = new Set<string>();
    committedPaths.current = carried;
    if (committed && editorStates) {
      for (const [key, state] of editorStates) {
        if (!key.startsWith(`${PENDING_KEY}:`)) continue;
        const path = key.slice(PENDING_KEY.length + 1);
        editorStates.set(embedded ? `${realKey}:${path}` : path, state);
        carried.add(path);
      }
    }
    deletePendingStates(editorStates);
  }, [pending.active, pending.commits, editorStates, embedded, realKey]);
  // constraint: 引き継ぎは、同じ描画で作るエディタにだけ使う。子の Effect の後に消す
  useEffect(() => {
    carriedFocus.set(false);
    committedPaths.current = new Set();
  });
  const showRemoved = selection.diffShownAt === resets;
  const [reported, setReported] = useState<{ key: string; report: DiffReport }>();
  const [announced, setAnnounced] = useState<{
    announcement: LiveAnnouncement;
    report: DiffReport;
  }>();
  const diffKey = activeFile === undefined ? undefined : `${editorKey}:${activeFile}`;
  const report = reported && reported.key === diffKey ? reported.report : undefined;
  const differs = report !== undefined && (report.isNew || report.rows.length > 0);
  const toggleDiff = () => {
    dispatch({ type: "toggle-diff", resets });
    const text = !showRemoved && report ? countSentence(report) : undefined;
    if (text !== undefined && report !== undefined) {
      setAnnounced((last) => ({
        announcement: { id: (last?.announcement.id ?? 0) + 1, text, urgency: "status" },
        report,
      }));
    }
  };

  return (
    <EditorFrame
      files={openFiles.map((path) => ({ id: path, label: nameOf(path) }))}
      onClose={(path) => dispatch({ type: "close-tab", path })}
      onSelect={(path) => dispatch({ type: "select-tab", path })}
      selectedId={activeFile}
      start={filesButton}
      emptyMessage="ファイルの一覧からファイルを開いてください。"
      tabsMark={{ "data-element": "ファイルのタブ", "data-kind": "操作" }}
      tabsTestId="playground-code-file-tabs"
      bodyMark={{ "data-element": "エディタ", "data-kind": "入力" }}
      bodyTestId="playground-code-editor"
      keepActions={saveShown}
      hideTabs={hideFileTabs}
      minBodyHeight={breadcrumbs ? "none" : minBodyHeight}
      actions={
        <span className={styles["actions"]}>
          {/* constraint: 知らせたときの差分のまま、オンの間だけ渡す。編集、ファイルの切り替え、戻す操作の後に、古い件数を残さないためである */}
          <LiveRegion
            announcement={
              showRemoved && announced?.report === report ? announced?.announcement : undefined
            }
          />
          {saveShown && save && (
            <SaveButton
              done={save.done}
              failed={save.failed}
              onSave={save.save}
              pending={save.pending}
              status={save.statusLabel}
            />
          )}
          {differs && <DiffButton onToggle={toggleDiff} pressed={showRemoved} />}
          {editable && activeFile !== undefined && (
            <>
              {/* constraint: 操作の説明は画面に常に出さず、? で開く。読み上げでは、エディタの説明として常に伝える */}
              <span className={styles["srOnly"]} id={hintId}>
                {EDITOR_HINT}
              </span>
              <HelpButton density="compact" label="エディタの操作のヘルプ">
                {EDITOR_HINT}
              </HelpButton>
            </>
          )}
        </span>
      }
      status={editable ? undefined : <span id={hintId}>読み取り専用</span>}
    >
      {(_, file) => (
        <>
          {breadcrumbs && <Breadcrumbs path={file.id} />}
          <FileEditor
            describedBy={hintId}
            files={editorFiles}
            initialText={
              (Object.hasOwn(project.files, file.id) ? project.files[file.id] : undefined) ?? ""
            }
            key={`${editorKey}:${file.id}`}
            focusOnMount={carriedFocus.get}
            editableOnMount={() => committedPaths.current.has(file.id)}
            onRemoveFocused={() => {
              carriedFocus.set(true);
            }}
            onInteract={onInteract}
            path={file.id}
            reporter={status?.reporter(file.id, editorKey)}
            stateKey={pending.active || embedded ? `${editorKey}:${file.id}` : file.id}
            baseText={Object.hasOwn(project.files, file.id) ? project.files[file.id] : undefined}
            onDiff={(next) => setReported({ key: `${editorKey}:${file.id}`, report: next })}
            showRemoved={showRemoved}
          />
          {report && <DiffList rows={report.rows} />}
        </>
      )}
    </EditorFrame>
  );
}
