import { useNoticeCenter } from "@fukuemon/ui";
import { useLayoutEffect } from "react";

/** 「お知らせ」の面を開閉する関数の組。 */
export type NoticeCenterHandle = { open: () => void; close: () => void };

/** テストで使う。ToastProvider の中に置くと、描くたびに「お知らせ」の面を開閉する関数を onHandle に渡す。 */
export function NoticeCenterBridge({
  onHandle,
}: {
  onHandle: (handle: NoticeCenterHandle) => void;
}) {
  const center = useNoticeCenter();
  useLayoutEffect(() => {
    if (!center) return;
    onHandle({ open: () => center.openPanel(), close: () => center.closePanel() });
  });
  return null;
}
