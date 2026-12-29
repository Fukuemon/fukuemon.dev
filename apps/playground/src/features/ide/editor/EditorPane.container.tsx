import { EditorFrame, HelpButton, type LiveAnnouncement, LiveRegion } from "@fukuemon/ui";
import { type ReactNode, useId, useState, useSyncExternalStore } from "react";

import { SaveButton } from "../../../shared/page-header/SaveButton";
import type { DiffReport } from "../../../shared/code-editor/line-diff-extension";
import { Breadcrumbs } from "./Breadcrumbs.view";
import { DiffButton } from "./DiffButton.view";
import { DiffList } from "./DiffList.view";
import { countSentence } from "./diff-text.logic";
import {
  runtimeKey,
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
  <EditorFrame files={[]} onSelect={() => undefined} state={{ kind: "pending" }}>
    {() => null}
  </EditorFrame>
);

const EDITOR_HINT = "Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。";

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/**
 * エディタのペイン。開いたファイルをタブで並べ、選んだファイルを実行環境から読んで編集させる。
 * breadcrumbs を渡すと、エディタの上にファイルのパスを出す。filesButton は、タブの帯の左に置く。saveButton を false にすると「保存」を置かない。
 */
export function EditorPane({
  breadcrumbs = false,
  filesButton,
  saveButton = true,
}: {
  breadcrumbs?: boolean;
  filesButton?: ReactNode;
  saveButton?: boolean;
}) {
  const { project, embedded, runtime, files, editorFiles, start } = useRuntime();
  const { resets } = useSqlEditorHistory();
  const { selection, dispatch } = useSelection();
  const status = useEditorStatus();
  const tree = files?.tree ?? noTree;
  const entries = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const { openFiles, activeFile } = shownFiles(selection, entries);
  const hintId = useId();
  const save = useProjectSave();
  const saveShown = saveButton && save !== undefined && !save.hidden;
  const editable = editorFiles !== undefined;
  // constraint: 記事の枠では、起動や再起動の前後でエディタを作り直さず、初期の状態に戻したときだけ作り直す。変換中の文字とフォーカスを保つためである
  const editorKey = embedded ? `reset:${resets}` : runtimeKey(runtime);
  const onInteract = embedded && start ? () => void start() : undefined;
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
            onInteract={onInteract}
            path={file.id}
            reporter={status?.reporter(file.id, editorKey)}
            stateKey={embedded ? `${editorKey}:${file.id}` : file.id}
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
