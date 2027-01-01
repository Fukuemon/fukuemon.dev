import { type RefObject, useEffect, useRef } from "react";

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
  active === document.body ||
  active === pressed ||
  Boolean(active?.closest("[data-notice-return]"));

/**
 * 切り替えに成功したときに、root の中の SQL の入力欄へフォーカスを移す。画面に出ていない入力欄には移らない。
 * 移すのは、その時点のフォーカスが、切り替えを始めたボタン、body、通知の戻し先のどれかにあるときだけである。
 */
export function useFocusInputAfterTakeover(
  { phase, count }: TakeoverState,
  root: RefObject<HTMLElement | null>,
): void {
  const seen = useRef(count);
  const pressed = usePressedButton(phase);
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    const frame = requestAnimationFrame(() => {
      if (!isLeftByPress(document.activeElement, pressed.current)) return;
      root.current?.querySelector<HTMLElement>(".cm-content")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [count, root, pressed]);
}
