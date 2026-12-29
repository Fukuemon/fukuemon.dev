import { useToast } from "@fukuemon/ui";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * 確認を出さない戻しの確定待ちの間、「取り消す」付きの Toast を出す。
 * 「取り消す」で undo、時間の経過で expire を呼ぶ。確定待ちがほかの理由で終わったときは、Toast を消すだけにする。
 */
export function usePendingResetToast({
  pending,
  undo,
  expire,
}: {
  pending: boolean;
  undo: () => void;
  expire: () => void;
}): void {
  const { show } = useToast();
  const handlers = useRef({ undo, expire });
  useLayoutEffect(() => {
    handlers.current = { undo, expire };
  });
  const open = useRef(show);
  useLayoutEffect(() => {
    open.current = show;
  });
  useEffect(() => {
    if (!pending) return undefined;
    return open.current({
      title: "初期の状態に戻しました",
      tone: "success",
      urgency: "status",
      undo: { label: "取り消す", onAction: () => handlers.current.undo() },
      onExpire: () => handlers.current.expire(),
    });
  }, [pending]);
}
