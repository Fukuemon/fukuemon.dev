import { type DragEvent, useEffect, useRef, useState } from "react";

import type { TreeViewProps } from "./TreeView";

/** ドラッグの間に、閉じた枝の上で止まってから開くまでの間。 */
const DRAG_OPEN_MS = 500;

/** 木の外からのドラッグ（OS のファイル）と見分けるための、DataTransfer の型。 */
const DRAG_TYPE = "application/x-fukuemon-tree-item";

type DropTarget = { id: string | undefined };

type UseTreeDragOptions = Pick<TreeViewProps, "onDropItem" | "canDropOn"> & {
  expanded: ReadonlySet<string>;
  setOpen: (id: string, isOpen: boolean) => void;
};

/** マウスのドラッグ＆ドロップで項目を移す操作。落とす先の塗りと、閉じた枝を開くまでの時を持つ。 */
export function useTreeDrag({ onDropItem, canDropOn, expanded, setOpen }: UseTreeDragOptions) {
  const [dropTarget, setDropTarget] = useState<DropTarget>();
  const dragging = useRef<string | undefined>(undefined);
  const openTimer = useRef<{ id: string; timer: number } | undefined>(undefined);
  const clearOpenTimer = () => {
    if (openTimer.current) window.clearTimeout(openTimer.current.timer);
    openTimer.current = undefined;
  };
  const endDrag = () => {
    dragging.current = undefined;
    clearOpenTimer();
    setDropTarget(undefined);
  };
  useEffect(() => clearOpenTimer, []);

  const isTreeDrag = (event: DragEvent) => event.dataTransfer.types.includes(DRAG_TYPE);

  /** 行か木の空いた所の上でドラッグしているときの、落とす先を決める。閉じた枝の上で止まったら、開くまでの時を測る。 */
  const dragOver = (event: DragEvent, target: DropTarget, branchToOpen?: string) => {
    if (!onDropItem || !isTreeDrag(event)) return;
    if (canDropOn?.(target.id) === false) {
      // constraint: 根の dragover へ伝えず、落とせない印のままにする
      event.stopPropagation();
      clearOpenTimer();
      if (dropTarget !== undefined) setDropTarget(undefined);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    if (dropTarget?.id !== target.id || dropTarget === undefined) setDropTarget(target);
    if (openTimer.current?.id === branchToOpen) return;
    clearOpenTimer();
    if (branchToOpen === undefined || expanded.has(branchToOpen)) return;
    openTimer.current = {
      id: branchToOpen,
      timer: window.setTimeout(() => {
        openTimer.current = undefined;
        setOpen(branchToOpen, true);
      }, DRAG_OPEN_MS),
    };
  };

  const drop = (event: DragEvent, targetId: string | undefined) => {
    if (!onDropItem || !isTreeDrag(event)) return;
    if (canDropOn?.(targetId) === false) {
      event.stopPropagation();
      endDrag();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const id = dragging.current ?? event.dataTransfer.getData(DRAG_TYPE);
    endDrag();
    if (!id) return;
    if (targetId !== undefined) setOpen(targetId, true);
    onDropItem(id, targetId);
  };

  const dragStart = (event: DragEvent, id: string, label: string) => {
    dragging.current = id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DRAG_TYPE, id);
    event.dataTransfer.setData("text/plain", label);
  };

  const dragLeave = (event: DragEvent<HTMLUListElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
      return;
    clearOpenTimer();
    setDropTarget(undefined);
  };

  return { dropTarget, dragOver, drop, dragStart, dragLeave, endDrag };
}
