import { useId, useState } from "react";

import { Button } from "../../base/Button/Button";
import { Dialog } from "../../base/Dialog/Dialog";
import { type TreeNode, TreeView } from "../../base/TreeView/TreeView";
import type { FileTreeProps } from "./FileTree";
import styles from "./FileTree.module.css";
import { ROOT_NODE, withIcons } from "./FileTreeIcons";
import {
  ancestorIds,
  directoriesOf,
  find,
  MOVE_REJECTED_MESSAGE,
  ROOT_ID,
} from "./file-tree-model";

type MoveDialogProps = {
  item: TreeNode;
  items: readonly TreeNode[];
  initialParentId: string | undefined;
  canMoveInto: (directoryId: string) => boolean;
  /** 選んだ先へ移す。断られたときは理由の文を返す。 */
  onMove: (parentId: string | undefined) => string | undefined | Promise<string | undefined>;
  onClose: () => void;
  testIds: FileTreeProps["testIds"];
  marks: FileTreeProps["marks"];
};

/**
 * 移す先のディレクトリを選ぶダイアログ。ディレクトリだけの木の先頭に、根の行を置く。初めは、項目のいまの親を選ぶ。
 * 「移動する」を押すと移し、断られたときは、木の下に理由を出してダイアログを開いたままにする。
 */
export function MoveDialog({
  item,
  items,
  initialParentId,
  canMoveInto,
  onMove,
  onClose,
  testIds,
  marks,
}: MoveDialogProps) {
  const [target, setTarget] = useState(initialParentId ?? ROOT_ID);
  // constraint: 選んだディレクトリが、開いている間に木から消えたら、根を選び直す
  if (target !== ROOT_ID && find(items, target)?.node.children === undefined) setTarget(ROOT_ID);
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const errorId = useId();
  const tree: TreeNode[] = [ROOT_NODE, ...directoriesOf(items, canMoveInto)];

  const confirm = () => {
    if (isBusy) return;
    const outcome = onMove(target === ROOT_ID ? undefined : target);
    if (!(outcome instanceof Promise)) return setError(outcome);
    setBusy(true);
    void outcome
      .catch(() => MOVE_REJECTED_MESSAGE)
      .then((problem) => {
        setBusy(false);
        setError(problem);
      });
  };

  return (
    <Dialog
      footer={
        <>
          <Button
            data-testid={testIds?.moveCancel}
            {...marks?.moveCancel}
            disabled={isBusy}
            onClick={onClose}
            variant="secondary"
          >
            やめる
          </Button>
          <Button
            data-testid={testIds?.moveConfirm}
            {...marks?.moveConfirm}
            isLoading={isBusy}
            onClick={confirm}
          >
            移動する
          </Button>
        </>
      }
      isOpen
      mark={marks?.moveDialog}
      onClose={() => !isBusy && onClose()}
      partMarks={{ title: marks?.moveTitle }}
      partTestIds={{ title: testIds?.moveTitle }}
      testId={testIds?.moveDialog}
      title={`${item.label} を移す`}
    >
      <div
        aria-describedby={error === undefined ? undefined : errorId}
        className={styles["moveForm"]}
      >
        <div className={styles["moveTree"]} data-testid={testIds?.moveTree} {...marks?.moveTree}>
          <TreeView
            defaultExpandedIds={ancestorIds(initialParentId)}
            density="compact"
            items={withIcons(tree)}
            label="移す先"
            onSelect={(id) => {
              setTarget(id);
              setError(undefined);
            }}
            selectedId={target}
            textSize="body-compact"
          />
        </div>
        {error !== undefined && (
          <span
            className={styles["moveFieldError"]}
            data-testid={testIds?.moveError}
            {...marks?.moveError}
            id={errorId}
            role="alert"
          >
            {error}
          </span>
        )}
      </div>
    </Dialog>
  );
}
