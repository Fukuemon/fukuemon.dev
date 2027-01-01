import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { KEY_BAR_TEST_ID } from "../key-bar/useKeyBarTarget";
import { INPUT_IDS } from "./useKeepInputFocus";

/** 枠の中で最後にフォーカスを受けた要素。input は、エディタか SQL の入力欄の中の要素であることを示す。keyBar は、キーの列の中の要素であることを示す。 */
type Held = { element: Element; input: boolean; keyBar: boolean };

type Ref<T> = { current: T };

const isShown = (element: Element) =>
  element.isConnected && element.checkVisibility({ visibilityProperty: true });

const isInput = (element: Element) =>
  INPUT_IDS.some((id) => element.closest(`[data-testid="${id}"]`) !== null);

function forgetHidden(held: Ref<Held | undefined>) {
  // constraint: 入力欄は lostControl が移さないので、スタイルの計算を強いる見え方の確認を省く
  if (!held.current || held.current.input) return;
  if (!isShown(held.current.element)) held.current = undefined;
}

/**
 * フォーカスを失った後も見えたままの要素は、訪問者が自分で外したものなので忘れる。
 * 配置の替わりを確かめている間（settling）を除いて消えた要素も、配置と関係なく消えたものなので忘れる。
 */
function trackFocus(held: Ref<Held | undefined>, settling: Ref<boolean>) {
  const frames = new Set<number>();
  const onFocusIn = ({ target }: FocusEvent) => {
    // constraint: 作り直しで外れた後は closest が包みまで届かないので、受けた時点で入力欄とキーの列かを記録する
    if (!(target instanceof Element)) return;
    held.current = {
      element: target,
      input: isInput(target),
      keyBar: target.closest(`[data-testid="${KEY_BAR_TEST_ID}"]`) !== null,
    };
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
  // constraint: 要素が外れても focusout を出さないブラウザがあるので、DOM の変化でも確かめる
  let pending: number | undefined;
  const observer = new MutationObserver(() => {
    if (pending !== undefined) return;
    // constraint: 子の部品は親より先に自分の描き直しで操作を外すことがあるので、親が配置の替わりの印を付ける次のフレームまで待つ
    pending = requestAnimationFrame(() => {
      pending = undefined;
      if (!settling.current) forgetHidden(held);
    });
  });
  observer.observe(document.body, {
    attributeFilter: ["class", "hidden", "style"],
    childList: true,
    subtree: true,
  });
  return () => {
    observer.disconnect();
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
    for (const frame of frames) cancelAnimationFrame(frame);
    if (pending !== undefined) cancelAnimationFrame(pending);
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
  const settling = useRef(false);
  const restore = useEffectEvent(() => {
    if (lostControl(held.current)) move();
    settling.current = false;
    forgetHidden(held);
  });
  useEffect(() => (enabled ? trackFocus(held, settling) : undefined), [enabled]);
  // constraint: 配置の替わりで外れる要素を MutationObserver が忘れる前に、描き直しと同じ処理の中で印を付ける
  useLayoutEffect(() => {
    settling.current = true;
  }, [enabled, layout]);
  useEffect(() => {
    if (!enabled) return undefined;
    // constraint: 新しい配置の要素は描き直しの Effect でも作るので、次のフレームで確かめる
    let frame = requestAnimationFrame(() => {
      const current = held.current;
      // constraint: キーの列は、このフレームの ResizeObserver の後に外れるので、次のフレームで確かめる
      if (current?.keyBar && isShown(current.element))
        frame = requestAnimationFrame(() => restore());
      else restore();
    });
    return () => cancelAnimationFrame(frame);
  }, [enabled, layout]);
}
