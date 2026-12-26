import { type ToastOptions, useToast } from "@fukuemon/ui";
import { useEffect, useEffectEvent } from "react";

/**
 * options がある間だけ Toast を出し、無くなるか文が替わると消す。訪問者が閉じた後は、文が替わるまで出し直さない。
 * 配置が替わっても作り直されないコンポーネントから呼ぶ。作り直すと、閉じた Toast を出し直して読み上げる。
 */
export function useToastWhile(options: ToastOptions | undefined): void {
  const { show } = useToast();
  const open = useEffectEvent(() => (options === undefined ? undefined : show(options)));
  const key = options && `${options.title}\n${options.message ?? ""}`;
  useEffect(() => open(), [key]);
}

/** text が現れるか替わるたびに、alert として 1 度読み上げる。続いている状態のバッジに使う。 */
export function useAnnounceWhen(text: string | undefined): void {
  const { announce } = useToast();
  useEffect(() => {
    if (text !== undefined) announce(text, "alert");
  }, [text, announce]);
}
