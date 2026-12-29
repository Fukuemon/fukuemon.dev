import { type RefObject, useEffect, useEffectEvent } from "react";

import { usePaneFocus } from "./usePaneFocus";

/** 開くペインの要求。 */
type Request<Pane> = { pane: Pane; focus: boolean };

/** 開くペインの要求と接続の Store。 */
export type PaneRequestSource<Pane> = {
  paneRequest: {
    subscribe: (onChange: () => void) => () => void;
    getSnapshot: () => Request<Pane> | undefined;
  };
  connection: { getSnapshot: () => { controlsPanes: boolean } | undefined };
};

/**
 * 記事がペインを切り替える間に届いた、開くペインの要求を画面に当てる。
 *
 * @param source - 要求と接続の Store
 * @param open - 要求のペインを選び、フォーカスを移す `data-pane` の値を返す。開けないペインは undefined を返す
 * @param enabled - false の間は要求を読まない
 * @param rootRef - ペインを囲む要素の ref。省くと作る
 * @returns ペインを囲む要素に付ける ref と、エディタとペインへフォーカスを移す関数
 */
export function usePaneRequest<Pane>(
  source: PaneRequestSource<Pane>,
  open: (pane: Pane) => string | undefined,
  enabled: boolean,
  rootRef?: RefObject<HTMLDivElement | null>,
) {
  const focus = usePaneFocus(rootRef);
  const apply = useEffectEvent(() => {
    const request = source.paneRequest.getSnapshot();
    if (!request || source.connection.getSnapshot()?.controlsPanes !== true) return;
    const target = open(request.pane);
    if (target !== undefined && request.focus) focus.focusPane(target);
  });
  useEffect(() => {
    if (!enabled) return undefined;
    return source.paneRequest.subscribe(() => apply());
  }, [source, enabled]);
  return focus;
}
