import { PaneTabs } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/Icons";
import type { LayoutMode } from "../layout/useLayoutMode";
import type { SqlConsolePanes } from "./useSqlPanes";

type SqlConsoleTabsProps = {
  /** 「入力」のタブの中身。 */
  input: ReactNode;
  /** 「結果」のタブの中身。 */
  results: ReactNode;
  panes: SqlConsolePanes;
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * 狭い配置の、「入力」「結果」と extra のタブ。
 * タブは、低い画面では左に、記事に埋め込んだときは上に、ほかは下に置く。
 */
export function SqlConsoleTabs({
  input,
  results,
  panes,
  mode,
  embedded,
  rootRef,
}: SqlConsoleTabsProps) {
  return (
    <div className="min-h-0 min-w-0 flex-1" ref={rootRef}>
      <PaneTabs
        items={[
          {
            id: "input",
            label: "入力",
            icon: EDITOR_ICON,
            content: (
              <div className="flex min-h-0 flex-1 flex-col gap-3 bg-surface-pane p-2">{input}</div>
            ),
          },
          {
            id: "result",
            label: "結果",
            icon: RESULT_ICON,
            content: (
              <div className="min-h-0 flex-1 overflow-auto bg-surface-pane p-2 scroll-fade-pane">
                {results}
              </div>
            ),
          },
          ...(panes.extra ?? []),
        ]}
        label="SQL のペイン"
        onSelect={panes.onSelect}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={panes.selected}
        testId="playground-code-sql-tabs"
      />
    </div>
  );
}
