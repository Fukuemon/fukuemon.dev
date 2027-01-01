import { type RefObject, use, useEffect, useEffectEvent, useRef } from "react";

import { EmbeddedFrameContext } from "../layout/embedded-frame";
import { noticeReturnFocusRef } from "../notices/return-focus";
import { useStore } from "../store/useStore";
import type { Takeover, TakeoverState } from "./takeover.adapter";

const IDLE: TakeoverState = { phase: "idle", count: 0 };
const NONE = { subscribe: () => () => undefined, getSnapshot: () => IDLE };

/** 「このタブで使う」の進み具合を読み、変わると描き直す。DB を持たない画面では takeover を省く。 */
export const useTakeoverState = (takeover: Takeover | undefined): TakeoverState =>
  useStore(takeover?.state ?? NONE);

/** 切り替えを始めた時点でフォーカスのあるボタンを持つ。ボタンに無いときは null である。 */
function usePressedButton(phase: TakeoverState["phase"]): RefObject<HTMLButtonElement | null> {
  const pressed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (phase !== "taking") return;
    const active = document.activeElement;
    pressed.current = active instanceof HTMLButtonElement ? active : null;
  }, [phase]);
  return pressed;
}

// constraint: 「お知らせ」から押すと、件数のボタンが消えるときに、フォーカスが通知の戻し先へ移る
const isLeftByPress = (active: Element | null, pressed: HTMLButtonElement | null) =>
  active === document.body || active === pressed || active === noticeReturnFocusRef.current;

// constraint: 枠では記事の側にフォーカスがあるときも activeElement が残るので移さない。単独の画面の hasFocus() は、窓が非アクティブなだけで false になるので見ない
const mayTakeFocus = (embedded: boolean, pressed: HTMLButtonElement | null) =>
  (!embedded || document.hasFocus()) && isLeftByPress(document.activeElement, pressed);

/** count が変わった後の描画のフレームで、その時点の onFrame を 1 回呼ぶ。 */
function useFrameAfterCountChange(count: number, onFrame: () => void): void {
  const seen = useRef(count);
  const run = useEffectEvent(onFrame);
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    const frame = requestAnimationFrame(() => run());
    return () => cancelAnimationFrame(frame);
  }, [count]);
}

/**
 * 切り替えに成功したときに、root の中の SQL の入力欄へフォーカスを移す。画面に出ていない入力欄には移らない。
 * 移すのは、その時点のフォーカスが、切り替えを始めたボタン、body、通知の戻し先の要素のどれかにあるときだけである。
 * 記事の枠では、枠の文書がフォーカスを持たないときは移さない。
 */
export function useFocusInputAfterTakeover(
  { phase, count }: TakeoverState,
  root: RefObject<HTMLElement | null>,
): void {
  const pressed = usePressedButton(phase);
  const embedded = use(EmbeddedFrameContext);
  useFrameAfterCountChange(count, () => {
    if (!mayTakeFocus(embedded, pressed.current)) return;
    root.current?.querySelector<HTMLElement>(".cm-content")?.focus();
  });
}
