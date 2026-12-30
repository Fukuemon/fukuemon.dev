import { useEffect, useLayoutEffect, useRef } from "react";

import { createStore } from "../store/store";
import { useStore } from "../store/useStore";

/** キーの列の「実行」が呼ぶ操作と、その状態。 */
export type KeyBarRun = Readonly<{ run: () => void; disabled: boolean; loading: boolean }>;

/** 「実行」の持ち主。`code` はページのヘッダの「実行」、`sql` は SQL の欄の「SQL を実行」と同じ操作である。 */
export type KeyBarRunSlot = "code" | "sql";

/** 持ち主ごとの「実行」。持ち主が画面に無い間は undefined。 */
export const keyBarRunStore = createStore<Partial<Record<KeyBarRunSlot, KeyBarRun>>>({});

/** キーの列を出しているか。出している間は、ファイルのタブの帯の「保存」を出さない。 */
export const keyBarShownStore = createStore(false);

/** キーの列を出しているかを読み、変わると描き直す。 */
export const useKeyBarShown = () => useStore(keyBarShownStore);

/**
 * ふだんの置き場の「実行」の操作と状態を、キーの列に渡す。呼んだコンポーネントが外れると取り下げる。
 *
 * @param slot - 「実行」の持ち主
 * @param value - ふだんの置き場のボタンが使う操作と状態
 */
export function useKeyBarRun(slot: KeyBarRunSlot, { run, disabled, loading }: KeyBarRun): void {
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    keyBarRunStore.set({
      ...keyBarRunStore.getSnapshot(),
      [slot]: { run: () => latest.current(), disabled, loading },
    });
  }, [slot, disabled, loading]);
  useEffect(
    () => () => {
      const { [slot]: _, ...rest } = keyBarRunStore.getSnapshot();
      keyBarRunStore.set(rest);
    },
    [slot],
  );
}
