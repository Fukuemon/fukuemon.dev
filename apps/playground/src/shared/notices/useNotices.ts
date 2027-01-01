import { type NoticeItem, type ToastOptions, useToast } from "@fukuemon/ui";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

/**
 * options がある間だけ Toast を出し、無くなるか文が替わると消す。訪問者が閉じた後は、文が替わるまで出し直さない。
 * revision が替わったときは、文が同じでも出し直す。
 * 配置が替わっても作り直されないコンポーネントから呼ぶ。作り直すと、閉じた Toast を出し直して読み上げる。
 */
export function useToastWhile(options: ToastOptions | undefined, revision = 0): void {
  const { show } = useToast();
  const open = useEffectEvent(() => (options === undefined ? undefined : show(options)));
  const key = options && `${options.title}\n${options.message ?? ""}`;
  useEffect(() => open(), [key, revision]);
}

/**
 * item がある間、id の通知を「今の状態」に登録し、無くなると解除する。toast が true のときは、登録と内容の変化のたびに Toast も出す。
 * toastAction が true のときは、失敗の Toast にも item.action のボタンを置く。
 * 復帰の操作は、登録した後に item.action が替わっても、最新の onAction を呼ぶ。
 * 解除は item が無くなったときだけで、呼ぶ側を外しても解除しない。配置が替わっても作り直されないコンポーネントから呼ぶ。
 */
export function useNoticeWhile(
  id: string,
  item: Omit<NoticeItem, "id"> | undefined,
  { toast = false, toastAction = false }: { toast?: boolean; toastAction?: boolean } = {},
): void {
  const { setNotice, removeNotice } = useToast();
  const actionRef = useRef(item?.action);
  useLayoutEffect(() => {
    actionRef.current = item?.action;
  });
  const sentKey = useRef<string>(undefined);
  const key =
    item && JSON.stringify([item.kind, item.label, item.title, item.message, item.action?.label]);
  const sync = useEffectEvent(() => {
    if (sentKey.current === key) return;
    sentKey.current = key;
    if (item === undefined) {
      removeNotice(id);
      return;
    }
    const action = item.action && {
      label: item.action.label,
      onAction: () => actionRef.current?.onAction(),
    };
    setNotice({ ...item, id, action }, { toast, toastAction });
  });
  useEffect(() => sync(), [id, key]);
}
