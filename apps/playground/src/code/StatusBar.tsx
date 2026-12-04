import { use, useSyncExternalStore } from "react";

import { EditorStatusContext, type EditorStatusStore } from "./editor-status";
import { languageNameOf } from "./language";
import { useShownFiles } from "./useShownFiles";

const noStatus: Pick<EditorStatusStore, "subscribe" | "getSnapshot"> = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/** 画面の下に、エディタで開いているファイルのカーソルの位置、インデント、言語を並べる帯。開いているファイルが無いときは出さない。 */
export function StatusBar() {
  const store = use(EditorStatusContext) ?? noStatus;
  const status = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { activeFile } = useShownFiles();
  if (activeFile === undefined) return null;
  const current = status?.path === activeFile ? status : undefined;
  return (
    <div
      className="flex h-6 shrink-0 items-center justify-end gap-4 border-t border-border bg-surface-pane-subtle px-3 font-sans text-compact text-text-secondary"
      data-testid="playground-code-status-bar"
    >
      {current && (
        <>
          <span>
            行 {current.line}、列 {current.column}
          </span>
          <span>{current.indent}</span>
        </>
      )}
      <span>{languageNameOf(activeFile)}</span>
    </div>
  );
}
