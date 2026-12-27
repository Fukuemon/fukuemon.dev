import { EditorFrame, HelpButton } from "@fukuemon/ui";
import { useId, useSyncExternalStore } from "react";

import { Breadcrumbs } from "./Breadcrumbs.view";
import {
  runtimeKey,
  useRuntime,
  useSelection,
  useSqlEditorHistory,
} from "../state/useRuntimeContext";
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
 * breadcrumbs を渡すと、エディタの上にファイルのパスを出す。
 */
export function EditorPane({ breadcrumbs = false }: { breadcrumbs?: boolean }) {
  const { project, embedded, runtime, files, editorFiles, start } = useRuntime();
  const { resets } = useSqlEditorHistory();
  const { selection, dispatch } = useSelection();
  const status = useEditorStatus();
  const tree = files?.tree ?? noTree;
  const entries = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const { openFiles, activeFile } = shownFiles(selection, entries);
  const hintId = useId();
  const editable = editorFiles !== undefined;
  // constraint: 記事の枠では、起動や再起動の前後でエディタを作り直さず、初期の状態に戻したときだけ作り直す。変換中の文字とフォーカスを保つためである
  const editorKey = embedded ? `reset:${resets}` : runtimeKey(runtime);
  const onInteract = embedded && start ? () => void start() : undefined;

  return (
    <EditorFrame
      files={openFiles.map((path) => ({ id: path, label: nameOf(path) }))}
      onClose={(path) => dispatch({ type: "close-tab", path })}
      onSelect={(path) => dispatch({ type: "select-tab", path })}
      selectedId={activeFile}
      emptyMessage="ファイルの一覧からファイルを開いてください。"
      tabsMark={{ "data-element": "ファイルのタブ", "data-kind": "操作" }}
      tabsTestId="playground-code-file-tabs"
      bodyMark={{ "data-element": "エディタ", "data-kind": "入力" }}
      bodyTestId="playground-code-editor"
      actions={
        editable && (
          <>
            {/* 操作の説明は画面に常に出さず、? で開く。読み上げでは、エディタの説明として常に伝える */}
            <span className={styles["srOnly"]} id={hintId}>
              {EDITOR_HINT}
            </span>
            <HelpButton density="compact" label="エディタの操作のヘルプ">
              {EDITOR_HINT}
            </HelpButton>
          </>
        )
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
          />
        </>
      )}
    </EditorFrame>
  );
}
