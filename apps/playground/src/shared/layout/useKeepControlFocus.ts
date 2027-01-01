import { useEffect, useEffectEvent, useRef } from "react";

import { INPUT_IDS } from "./useKeepInputFocus";

/** 枠の中で最後にフォーカスを受けた要素。input は、エディタか SQL の入力欄の中の要素であることを示す。 */
type Held = { element: Element; input: boolean };

const isShown = (element: Element) =>
  element.isConnected && element.checkVisibility({ visibilityProperty: true });

const isInput = (element: Element) =>
  INPUT_IDS.some((id) => element.closest(`[data-testid="${id}"]`) !== null);

/** フォーカスを失った後も見えたままの要素は、訪問者が自分で外したものなので忘れる。 */
function trackFocus(held: { current: Held | undefined }) {
  const frames = new Set<number>();
  const onFocusIn = ({ target }: FocusEvent) => {
    // constraint: 作り直しで外れた後は closest が包みまで届かないので、受けた時点で入力欄かを記録する
    if (target instanceof Element) held.current = { element: target, input: isInput(target) };
  };
  const onFocusOut = ({ target }: FocusEvent) => {
    // constraint: 配置の替わりで外れる要素は、この通知の時点ではまだ見えているので、次のフレームで確かめる
    frames.add(
      requestAnimationFrame(() => {
        const element = held.current?.element;
        if (element !== target || element === undefined) return;
        if (isShown(element) && document.activeElement !== element) held.current = undefined;
      }),
    );
  };
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    for (const frame of frames) cancelAnimationFrame(frame);
  };
}

/** 持っていた操作が消えるか隠れて、フォーカスの持ち主が無くなったか。 */
function lostControl(held: Held | undefined) {
  if (held === undefined || held.input || !document.hasFocus()) return false;
  const active = document.activeElement;
  if (active !== null && active !== document.body && active !== held.element) return false;
  return !isShown(held.element);
}

/**
 * 配置が替わって、フォーカスのあった操作（タブ、ボタンなど）が消えるか隠れるときに、フォーカスを移し直す。
 * エディタと SQL の入力欄は `useKeepInputFocus` が扱う。記事の側かほかのウィンドウにフォーカスがある間は移さない。
 *
 * @param enabled - false の間は何もしない
 * @param layout - 配置を表す値。替わるたびに確かめる
 * @param move - 替わった後の配置の移し先へフォーカスを移す関数
 */
export function useKeepControlFocus(enabled: boolean, layout: string, move: () => void): void {
  const held = useRef<Held>(undefined);
  const restore = useEffectEvent(() => {
    if (lostControl(held.current)) move();
  });
  useEffect(() => (enabled ? trackFocus(held) : undefined), [enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    // constraint: 新しい配置の要素は描き直しの Effect でも作るので、次のフレームで確かめる
    const frame = requestAnimationFrame(() => restore());
    return () => cancelAnimationFrame(frame);
  }, [enabled, layout]);
}
