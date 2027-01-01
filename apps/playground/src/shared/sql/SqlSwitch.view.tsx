import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

import styles from "./SqlSwitch.module.css";

/** SQL の切り替えで選ぶ項目。結果、テーブルの一覧、ER 図。 */
export type SqlSwitchItem = "result" | "tables" | "er";

/**
 * 狭い配置の SQL のタブの中で、SQL の入力欄と結果、テーブルの一覧、ER 図を切り替える「SQL の切り替え」。
 * 結果は Activity で隠して残し、テーブルの一覧から戻っても結果の表を消さない。テーブルの一覧と ER 図は、出している間だけ描いて DB から読む。
 */
export function SqlSwitch({
  selected,
  onSelect,
  results,
  tables,
  er,
  bottom = false,
  tabsHidden = false,
}: {
  selected: SqlSwitchItem;
  onSelect: (item: SqlSwitchItem) => void;
  results: ReactNode;
  tables: ReactNode;
  er: ReactNode;
  /** 画面の下のパネルに置くときは true にする。Toast がタブの並びを避ける。 */
  bottom?: boolean;
  /** true のときは、タブの帯の場所を空けて、帯を画面と読み上げから隠す。 */
  tabsHidden?: boolean;
}) {
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["content"]}>
      <Activity mode={selected === "result" ? "visible" : "hidden"}>{results}</Activity>
      {selected === "tables" && <div className={styles["tables"]}>{tables}</div>}
      {selected === "er" && er}
    </div>
  );
  return (
    <div
      className={styles["root"]}
      data-element="SQL の切り替え"
      data-kind="操作"
      data-sql-switch=""
      data-tabs-hidden={tabsHidden ? "" : undefined}
      data-testid="playground-code-sql-switch"
    >
      <Tabs
        band="subtle"
        density="compact"
        items={[
          { id: "result", label: "結果", content },
          { id: "tables", label: "テーブル", content },
          { id: "er", label: "ER 図", content },
        ]}
        label="SQL の切り替え"
        onSelect={(id) => onSelect(id === "tables" || id === "er" ? id : "result")}
        panel="flush"
        selectedId={selected}
        toastAvoid={bottom ? "bottom" : undefined}
      />
    </div>
  );
}
