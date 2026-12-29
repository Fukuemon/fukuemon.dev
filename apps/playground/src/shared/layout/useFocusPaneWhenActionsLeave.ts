import { useEffect, useEffectEvent } from "react";

/** 記事が「保存」と「実行」を自分のバーに出すかを持つ Store。 */
export type ActionsPlacementStore = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => { actionsInBar: boolean } | undefined;
};

/** 帯の「保存」と「実行」のボタン。 */
const ACTION_BUTTONS = '[data-element="「保存」ボタン"], [data-element="「実行」ボタン"]';

/**
 * 「保存」と「実行」が記事のバーへ移るとき、帯のそのボタンにあったフォーカスを、選んでいるペインへ移す。
 *
 * @param store - 記事との接続の Store
 * @param focusPane - 選んでいるペインへフォーカスを移す関数
 */
export function useFocusPaneWhenActionsLeave(
  store: ActionsPlacementStore,
  focusPane: () => void,
): void {
  const focus = useEffectEvent(focusPane);
  useEffect(() => {
    let inBar = store.getSnapshot()?.actionsInBar ?? false;
    return store.subscribe(() => {
      const next = store.getSnapshot()?.actionsInBar ?? false;
      const left = next && !inBar;
      inBar = next;
      // constraint: ボタンは次の描画で消え、フォーカスが body に移るので、消える前に持ち主を確かめる
      if (left && document.activeElement?.matches(ACTION_BUTTONS)) focus();
    });
  }, [store]);
}
