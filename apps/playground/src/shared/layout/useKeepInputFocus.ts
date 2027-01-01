import { useEffect } from "react";

import { focusShownPane } from "./focus-shown-pane";
import type { PaneRequestSource } from "./usePaneRequest";

/** 配置が替わると作り直される入力欄の `data-testid`。エディタと SQL の入力欄。 */
export const INPUT_IDS = ["playground-code-editor", "playground-code-sql-query"];

type ConnectionStore = PaneRequestSource<unknown>["connection"] & {
  subscribe: (onChange: () => void) => () => void;
};

/** 枠の中でフォーカスを持つ入力欄の `data-testid`。記事の側にフォーカスがあるときは undefined。 */
function focusedInput() {
  if (!document.hasFocus()) return undefined;
  return INPUT_IDS.find((id) => document.activeElement?.closest(`[data-testid="${id}"]`) !== null);
}

function restoreFocus(id: string) {
  const input = document.querySelector<HTMLElement>(`[data-testid="${id}"] .cm-content`);
  if (input?.checkVisibility()) input.focus();
  else focusShownPane();
}

/** 記事がペインを切り替えるかが替わるたびに、替わる前の入力欄のフォーカスを移し直す。返り値は購読を外す。 */
function keepFocus(connection: ConnectionStore) {
  let controlsPanes = connection.getSnapshot()?.controlsPanes;
  let frame = 0;
  const onChange = () => {
    const next = connection.getSnapshot()?.controlsPanes;
    if (next === controlsPanes) return;
    controlsPanes = next;
    // constraint: この通知の時点では前の配置が残っている。新しい入力欄は描き直しの Effect で作るので、次のフレームで探す
    const id = focusedInput();
    if (id === undefined) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => restoreFocus(id));
  };
  const unsubscribe = connection.subscribe(onChange);
  return () => {
    unsubscribe();
    cancelAnimationFrame(frame);
  };
}

/**
 * 記事がペインを切り替えるかが替わって配置が替わるときに、エディタか SQL の入力欄にあったフォーカスを、替わった後の同じ入力欄に戻す。
 * 同じ入力欄が見えていないときは、選んでいるペインに移す。
 *
 * @param connection - 接続の Store
 * @param enabled - false の間は何もしない
 */
export function useKeepInputFocus(connection: ConnectionStore, enabled: boolean) {
  useEffect(() => (enabled ? keepFocus(connection) : undefined), [connection, enabled]);
}
