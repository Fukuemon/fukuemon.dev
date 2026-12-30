import type { PaneTabItem } from "@fukuemon/ui";
import { useState } from "react";

import { usePaneFocus } from "../layout/usePaneFocus";

/** 狭い配置のタブ。選んだタブを呼ぶ側が持つと、配置が替わって SqlConsole を作り直しても残る。 */
export type SqlConsolePanes = {
  /** 選んだタブの id。「エディタ」と「結果」のほかに、extra のタブの id を取る。 */
  selected: string;
  onSelect: (id: string) => void;
  /** 「エディタ」「結果」の後に並べるタブ。 */
  extra?: readonly PaneTabItem[];
};

/**
 * 狭い配置のタブの選択と、実行の後に「結果」のタブを選んでフォーカスを移す処理を返す。
 * given を渡さないときは、選んだタブをこのフックが持ち、「エディタ」から始める。
 */
export function useSqlPanes(given: SqlConsolePanes | undefined) {
  const [own, setOwn] = useState<string>("input");
  const panes = given ?? { selected: own, onSelect: setOwn };
  const { rootRef, focusSelectedTab } = usePaneFocus();

  const showResult = () => {
    panes.onSelect("result");
    focusSelectedTab();
  };

  return { panes, rootRef, showResult };
}
