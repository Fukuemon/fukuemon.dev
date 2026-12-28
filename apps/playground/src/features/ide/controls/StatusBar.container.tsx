import { useSyncExternalStore } from "react";

import { StatusBarFrame } from "../../../shared/notices/StatusBarFrame";
import { ShortcutsButton } from "../../../shared/page-header/ShortcutsButton";
import { useSelection } from "../state/useRuntimeContext";
import { type EditorStatusStore, useEditorStatus } from "../state/useEditorStatus";
import { languageNameOf } from "../state/language.logic";

const noStatus: Pick<EditorStatusStore, "subscribe" | "getSnapshot"> = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/**
 * 画面の下の状態の行。details のときは、エディタで開いているファイルのカーソルの位置、インデント、言語を左に並べる。
 * 実行環境の起動を待たない。起動の間も、エディタが作られる前も、開くファイルの言語の名前を出す。
 */
export function StatusBar({
  details,
  embedded,
  onShowKeys,
}: {
  details: boolean;
  embedded: boolean;
  /** 渡すと、「キーの一覧」のボタンを出す。PC の配置で渡す。 */
  onShowKeys?: () => void;
}) {
  const store = useEditorStatus() ?? noStatus;
  const status = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { selection } = useSelection();
  const path = status?.path ?? selection.activeFile;
  return (
    <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
      {details && path !== undefined && (
        <>
          {status && (
            <>
              <span>
                行 {status.line}、列 {status.column}
              </span>
              <span>{status.indent}</span>
            </>
          )}
          <span>{languageNameOf(path)}</span>
        </>
      )}
      {onShowKeys && <ShortcutsButton onClick={onShowKeys} />}
    </StatusBarFrame>
  );
}
