import { useSyncExternalStore } from "react";

import { StatusBarFrame } from "../../../shared/notices/StatusBarFrame";
import { SaveStatus } from "../../../shared/page-header/SaveStatus";
import { ShortcutsButton } from "../../../shared/page-header/ShortcutsButton";
import { useProjectSave } from "../state/useProjectSave";
import { useFileTree, useSelection } from "../state/useRuntimeContext";
import { type EditorStatusStore, useEditorStatus } from "../state/useEditorStatus";
import { languageNameOf } from "../state/language.logic";
import { shownFiles } from "../state/selection.logic";

const noStatus: Pick<EditorStatusStore, "subscribe" | "getSnapshot"> = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/**
 * 画面の下の状態の行。保存の状態を左端に出し、保存の通知がある間は出さない。details のときは、エディタで開いているファイルのカーソルの位置、インデント、言語を左に並べる。
 * 実行環境の起動を待たない。起動の間も、エディタが作られる前も、開くファイルの言語の名前を出す。開いているファイルが無いときは出さない。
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
  const save = useProjectSave();
  const tree = useFileTree();
  const path = status?.path ?? shownFiles(selection, tree).activeFile;
  return (
    <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
      {save && !save.hidden && !save.alert && (
        <SaveStatus label={save.statusLabel} pending={save.pending} />
      )}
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
