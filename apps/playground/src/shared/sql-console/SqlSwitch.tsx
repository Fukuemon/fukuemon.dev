import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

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
}: {
  selected: SqlSwitchItem;
  onSelect: (item: SqlSwitchItem) => void;
  results: ReactNode;
  tables: ReactNode;
  er: ReactNode;
}) {
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className="flex min-h-0 flex-1 flex-col *:min-h-0 *:flex-1">
      <Activity mode={selected === "result" ? "visible" : "hidden"}>{results}</Activity>
      {selected === "tables" && <div className="flex flex-col bg-surface-pane p-3">{tables}</div>}
      {selected === "er" && er}
    </div>
  );
  return (
    <div
      className="relative flex size-full min-h-0 flex-col bg-surface-pane [&>div>div>[role=tablist]]:px-1"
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
      />
    </div>
  );
}
