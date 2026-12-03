import { EditorFrame, HelpButton } from "@fukuemon/ui";
import { useId, useSyncExternalStore } from "react";

import { runtimeKey, useRuntime, useSelection } from "./context";
import { FileEditor } from "./FileEditor";
import { shownFiles } from "./selection";
import { nameOf } from "./tree";

const EDITOR_HINT = "Tab でインデントし、Esc の後の Tab でエディタの外へ移ります。";

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/** エディタのペイン。開いたファイルをタブで並べ、選んだファイルを実行環境から読んで編集させる。 */
export function EditorPane() {
  const { project, runtime } = useRuntime();
  const { selection, dispatch } = useSelection();
  const tree = runtime?.files.tree ?? noTree;
  const entries = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const { openFiles, activeFile } = shownFiles(selection, entries);
  const hintId = useId();

  return (
    <EditorFrame
      files={openFiles.map((path) => ({ id: path, label: nameOf(path) }))}
      onClose={(path) => dispatch({ type: "close-tab", path })}
      onSelect={(path) => dispatch({ type: "select-tab", path })}
      selectedId={activeFile}
      actions={
        runtime && (
          <>
            {/* 操作の説明は画面に常に出さず、? で開く。読み上げでは、エディタの説明として常に伝える */}
            <span className="sr-only" id={hintId}>
              {EDITOR_HINT}
            </span>
            <HelpButton density="compact" label="エディタの操作のヘルプ">
              {EDITOR_HINT}
            </HelpButton>
          </>
        )
      }
      status={runtime ? undefined : <span id={hintId}>読み取り専用</span>}
    >
      {(_, file) => (
        <FileEditor
          describedBy={hintId}
          files={runtime?.files}
          initialText={
            (Object.hasOwn(project.files, file.id) ? project.files[file.id] : undefined) ?? ""
          }
          key={`${runtimeKey(runtime)}:${file.id}`}
          path={file.id}
        />
      )}
    </EditorFrame>
  );
}
