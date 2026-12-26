import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

import styles from "./SqlPanels.module.css";

/**
 * 広い配置の SQL だけの画面の、SQL と ER 図を切り替えるタブ。
 * SQL は Activity で隠して残し、ER 図から戻っても入力欄と結果の表を消さない。ER 図は、出している間だけ描いて DB から読む。
 */
export function SqlPanels({
  selected,
  onSelect,
  sql,
  er,
}: {
  selected: "sql" | "er";
  onSelect: (panel: "sql" | "er") => void;
  sql: ReactNode;
  er: ReactNode;
}) {
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["content"]}>
      <Activity mode={selected === "sql" ? "visible" : "hidden"}>{sql}</Activity>
      {selected === "er" && er}
    </div>
  );
  return (
    <div data-element="パネルのタブ" data-kind="操作" data-testid="playground-code-panel-tabs">
      <Tabs
        band="subtle"
        density="compact"
        items={[
          { id: "sql", label: "SQL", content },
          { id: "er", label: "ER 図", content },
        ]}
        label="SQL、ER 図"
        onSelect={(id) => onSelect(id === "er" ? "er" : "sql")}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
