import { type RefObject, useEffect, useRef } from "react";

import { useStore } from "../store/useStore";
import type { Takeover, TakeoverState } from "./takeover.adapter";

const IDLE: TakeoverState = { phase: "idle", count: 0 };
const NONE = { subscribe: () => () => undefined, getSnapshot: () => IDLE };

/** 「このタブで使う」の進み具合を読み、変わると描き直す。DB を持たない画面では takeover を省く。 */
export const useTakeoverState = (takeover: Takeover | undefined): TakeoverState =>
  useStore(takeover?.state ?? NONE);

/** 切り替えに成功したときに、root の中の SQL の入力欄へフォーカスを移す。画面に出ていない入力欄には移らない。 */
export function useFocusInputAfterTakeover(
  count: number,
  root: RefObject<HTMLElement | null>,
): void {
  const seen = useRef(count);
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    const frame = requestAnimationFrame(() => {
      root.current?.querySelector<HTMLElement>(".cm-content")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [count, root]);
}
