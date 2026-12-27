import { ConfirmDialog, FileTree, useToast } from "@fukuemon/ui";
import { useEffect, useSyncExternalStore } from "react";

import { StateBadge } from "../../shared/notices/StateBadge";
import { useRuntime, useSelection } from "./useRuntimeContext";
import { MOVE_DIALOG_MARKS, MOVE_DIALOG_TEST_IDS } from "./messages.logic";
import { canMoveInto, projectEntries, toTreeNodes } from "./tree.logic";
import { useFileOperations } from "./useFileOperations";
import styles from "./FilesPane.module.css";

/** 読み込みを待つ間の、ファイルの木。sidebar は広い配置の左の列に置くときのものである。 */
export const filesFallback = (
  <FileTree items={[]} onSelect={() => undefined} state={{ kind: "pending" }} />
);
export const sidebarFilesFallback = (
  <FileTree items={[]} onSelect={() => undefined} sidebar state={{ kind: "pending" }} />
);

const FAILURE_TITLE = "ファイルを操作できませんでした";

const noTree = { subscribe: () => () => undefined, getSnapshot: () => undefined };

/**
 * ファイルのツリーのペイン。実行環境のファイルの一覧を読み、作成、名前の変更、移動、削除を実行環境に渡す。
 * sidebar のときは、面を地の色で塗る。PC の配置で、画面の左に並べるときに使う。
 */
export function FilesPane({ sidebar = false }: { sidebar?: boolean }) {
  const { project, runtime } = useRuntime();
  const { selection, dispatch } = useSelection();
  const tree = runtime?.files.tree ?? noTree;
  const live = useSyncExternalStore(tree.subscribe, tree.getSnapshot);
  const entries = live ?? projectEntries(project.files);
  const kinds = new Map(entries.map((entry) => [entry.path, entry.kind]));
  const { operations, removing, failure, failureCount, cancelRemove, confirmRemove } =
    useFileOperations({
      files: runtime?.files,
      kinds,
      dispatch,
    });
  const { announce } = useToast();

  useEffect(() => {
    if (failure !== undefined) announce(`${FAILURE_TITLE} ${failure}`, "alert");
  }, [failure, failureCount, announce]);

  return (
    <div
      className={styles["root"]}
      data-element="ファイルの一覧"
      data-kind="操作"
      data-testid="playground-code-files"
    >
      <FileTree
        items={toTreeNodes(entries)}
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
      />
      {failure !== undefined && (
        <div className={styles["failure"]}>
          <StateBadge
            align="start"
            label="操作失敗"
            name="file-failed"
            title={FAILURE_TITLE}
            tone="danger"
          >
            {failure}
          </StateBadge>
        </div>
      )}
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
