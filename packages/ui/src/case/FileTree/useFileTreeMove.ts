import { useRef, useState } from "react";

import type { TreeNode } from "../../base/TreeView/TreeView";
import type { FileTreeProps, FileTreeResult } from "./FileTree";
import { ancestorIds, find, MOVE_REJECTED_MESSAGE, moveProblemOf } from "./file-tree-model";

type UseFileTreeMoveOptions = Pick<FileTreeProps, "onMove"> & {
  items: readonly TreeNode[];
  canMoveInto: (directoryId: string) => boolean;
};

/** 項目を移す操作の状態。移す先を選ぶダイアログと、ドラッグ＆ドロップの両方の入口を持つ。 */
export function useFileTreeMove({ items, canMoveInto, onMove }: UseFileTreeMoveOptions) {
  const [moving, setMoving] = useState<string>();
  const [moveError, setMoveError] = useState<string>();
  const [revealId, setRevealId] = useState<string>();
  const movingItem = moving === undefined ? undefined : find(items, moving);
  // constraint: ダイアログを開いている間に、移す項目が木から消えたら、ダイアログを閉じる
  if (moving !== undefined && movingItem === undefined) setMoving(undefined);

  /** 移す先にできるか。canMoveInto が false を返すディレクトリの下も、移す先にしない。根は常に移す先にできる。 */
  const isMoveTarget = (parentId: string | undefined) =>
    parentId === undefined || ancestorIds(parentId).every((id) => canMoveInto(id));

  /** 項目を移す。いまの親へ移すときは何もしない。断ったときは理由の文を返す。 */
  const move = (
    id: string,
    parentId: string | undefined,
  ): string | undefined | Promise<string | undefined> => {
    if (!isMoveTarget(parentId)) return undefined;
    const problem = moveProblemOf(items, id, parentId);
    if (problem === null) return undefined;
    if (problem !== undefined) return problem;
    const settleMove = (result: FileTreeResult | undefined) => {
      if (result !== undefined && "error" in result) return result.error;
      if (result !== undefined) setRevealId(result.id);
      return undefined;
    };
    const outcome = onMove?.(id, parentId);
    return outcome instanceof Promise ? outcome.then(settleMove) : settleMove(outcome);
  };

  // constraint: 呼ぶ側が決めるまで、次のドロップを受けない。古い木で判定しないためである
  const dropping = useRef(false);
  const drop = (id: string, parentId: string | undefined) => {
    if (dropping.current) return;
    setMoveError(undefined);
    const problem = move(id, parentId);
    if (!(problem instanceof Promise)) return setMoveError(problem);
    dropping.current = true;
    void problem
      .catch(() => MOVE_REJECTED_MESSAGE)
      .then((message) => {
        dropping.current = false;
        setMoveError(message);
      });
  };

  const openDialog = (id: string) => {
    setMoveError(undefined);
    setMoving(id);
  };

  return {
    movingItem,
    moveError,
    revealId,
    clearReveal: () => setRevealId(undefined),
    isMoveTarget,
    move,
    drop,
    openDialog,
    closeDialog: () => setMoving(undefined),
  };
}
