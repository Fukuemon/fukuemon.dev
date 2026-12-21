import { use, useSyncExternalStore } from "react";

import { useSelection } from "./useRuntimeContext";
import { EditorStatusContext, type EditorStatusStore } from "./useEditorStatus";
import { languageNameOf } from "./language.logic";

const noStatus: Pick<EditorStatusStore, "subscribe" | "getSnapshot"> = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/**
 * 画面の下に、エディタで開いているファイルのカーソルの位置、インデント、言語を並べる帯。開いているファイルが無いときは出さない。
 * 実行環境の起動を待たない。起動の間も、エディタが作られる前も、開くファイルの言語の名前を出す。
 */
export function StatusBar() {
  const store = use(EditorStatusContext) ?? noStatus;
  const status = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { selection } = useSelection();
  const path = status?.path ?? selection.activeFile;
  if (path === undefined) return null;
  return (
    <div
      className="flex h-6 shrink-0 items-center justify-end gap-4 border-t border-border bg-surface-pane-subtle px-3 font-sans text-compact text-text-secondary"
      data-testid="playground-code-status-bar"
    >
      {status && (
        <>
          <span>
            行 {status.line}、列 {status.column}
          </span>
          <span>{status.indent}</span>
        </>
      )}
      <span>{languageNameOf(path)}</span>
    </div>
  );
}
