import {
  ConfirmDialog,
  FileTree,
  Notice,
  PlaceholderLines,
  useNoticeCenter,
  useToast,
} from "@fukuemon/ui";
import { useEffect, useSyncExternalStore } from "react";

import {
  useRuntime,
  useSelection,
  useUnsavablePaths,
  useUnsavedPaths,
} from "../state/useRuntimeContext";
import { shownFiles } from "../state/selection.logic";
import { useFileStates } from "./useFileStates";
import {
  FILE_FAILURE_NOTICE_ID,
  MOVE_DIALOG_MARKS,
  MOVE_DIALOG_TEST_IDS,
} from "../session/messages.logic";
import {
  ancestorDirectories,
  canMoveInto,
  projectEntries,
  toTreeNodes,
  TRAILING_IDS,
  trailingLast,
} from "../state/tree.logic";
import { useFileOperations } from "./useFileOperations";
import styles from "./FilesPane.module.css";

/** 読み込みを待つ間の、面を塗らないファイルの木。狭い配置の引き出しの中で使う。 */
export const filesFallback = (
  <FileTree
    items={[]}
    onSelect={() => undefined}
    state={{ kind: "pending", content: <PlaceholderLines count={6} /> }}
  />
);
/** 読み込みを待つ間の、面を地の色で塗ったファイルの木。広い配置の左の列で使う。 */
export const sidebarFilesFallback = (
  <FileTree
    items={[]}
    onSelect={() => undefined}
    sidebar
    state={{ kind: "pending", content: <PlaceholderLines count={6} /> }}
  />
);

const FAILURE_TITLE = "ファイルを操作できませんでした";

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/**
 * ファイルのツリーのペイン。実行環境のファイルの一覧を読み、作成、名前の変更、移動、削除を実行環境に渡す。
 * sidebar のときは、面を地の色で塗る。PC の配置で、画面の左に並べるときに使う。
 * sidebar でないとき（引き出しの中）は、状態の行が隠れるので、失敗の通知の題と理由を一覧の上にも出す。
 */
export function FilesPane({ sidebar = false }: { sidebar?: boolean }) {
  const { project, files } = useRuntime({ keepsInput: true });
  const { selection, dispatch } = useSelection();
  const tree = files?.tree ?? noTree;
  const live = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const entries = live ?? projectEntries(project.files);
  const kinds = new Map(entries.map((entry) => [entry.path, entry.kind]));
  const fileStates = useFileStates({
    files,
    base: project.files,
    entries,
    unsaved: useUnsavedPaths(),
    unsavable: useUnsavablePaths(),
  });
  const { activeFile } = shownFiles(selection, live);
  const { setNotice, removeNotice } = useToast();
  const { operations, removing, failure, failureCount, cancelRemove, confirmRemove } =
    useFileOperations({
      files,
      kinds,
      dispatch,
      onStart: () => removeNotice(FILE_FAILURE_NOTICE_ID),
    });

  const center = useNoticeCenter();
  const hiddenFailure = sidebar
    ? undefined
    : center?.items.find((item) => item.id === FILE_FAILURE_NOTICE_ID);

  // constraint: 作り直した FilesPane は failure が無いので、残っている通知を消さない。消すのは次の操作を始めたときである
  useEffect(() => {
    if (failure === undefined) return;
    setNotice(
      {
        id: FILE_FAILURE_NOTICE_ID,
        kind: "danger",
        label: FAILURE_TITLE,
        title: FAILURE_TITLE,
        message: failure,
      },
      { toast: true },
    );
  }, [failure, failureCount, setNotice]);

  return (
    <div
      className={styles["root"]}
      data-element="ファイルの一覧"
      data-kind="操作"
      data-testid="playground-code-files"
    >
      {hiddenFailure && (
        <div className={styles["failure"]}>
          <Notice density="compact" title={hiddenFailure.title} tone="danger">
            {hiddenFailure.message}
          </Notice>
        </div>
      )}
      <FileTree
        items={toTreeNodes(trailingLast(entries))}
        mutedIds={TRAILING_IDS}
        defaultExpandedIds={ancestorDirectories(project.open)}
        marks={MOVE_DIALOG_MARKS}
        sidebar={sidebar}
        testIds={MOVE_DIALOG_TEST_IDS}
        onCreate={operations?.create}
        onCreateDirectory={operations?.createDirectory}
        onDelete={operations?.askRemove}
        onRename={operations?.rename}
        canMoveInto={canMoveInto}
        onMove={operations?.move}
        onSelect={(path) =>
          dispatch({ type: "select-item", path, isFile: kinds.get(path) === "file" })
        }
        selectedId={selection.treeItem}
        currentId={kinds.get(activeFile ?? "") === "file" ? activeFile : undefined}
        fileStates={fileStates}
      />
      <ConfirmDialog
        confirmLabel="削除する"
        isOpen={removing !== undefined}
        onCancel={cancelRemove}
        onConfirm={confirmRemove}
        title={`${removing ?? ""} を削除しますか`}
      >
        {kinds.get(removing ?? "") === "directory"
          ? "ディレクトリと、その中のファイルを全て削除します。削除したファイルは戻せません。"
          : "削除したファイルは戻せません。"}
      </ConfirmDialog>
    </div>
  );
}
