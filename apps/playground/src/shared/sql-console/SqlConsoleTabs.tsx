import { PaneTabs } from "@fukuemon/ui";
import { ToastHost } from "../notices/ToastHost";
import type { ReactNode, Ref } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/Icons";
import type { LayoutMode } from "../layout/useLayoutMode";
import type { SqlConsolePanes } from "./useSqlPanes";
import styles from "./SqlConsoleTabs.module.css";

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
    <div className={styles["root"]} ref={rootRef}>
      <PaneTabs
        items={[
          {
            id: "input",
            label: "入力",
            icon: EDITOR_ICON,
            content: <div className={styles["input"]}>{input}</div>,
          },
          {
            id: "result",
            label: "結果",
            icon: RESULT_ICON,
            content: <div className={styles["result"]}>{results}</div>,
          },
          ...(panes.extra ?? []),
        ].map((item) => ({
          ...item,
          content: <ToastHost active={item.id === panes.selected}>{item.content}</ToastHost>,
        }))}
        label="SQL のペイン"
        onSelect={panes.onSelect}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={panes.selected}
        testId="playground-code-sql-tabs"
      />
    </div>
  );
}
