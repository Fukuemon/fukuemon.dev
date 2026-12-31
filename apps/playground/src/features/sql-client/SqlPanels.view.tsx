import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

import styles from "./SqlPanels.module.css";

/**
 * 広い配置の SQL だけの画面の、エディタの下に置く、結果と ER 図を切り替えるタブ。
 * 結果は Activity で隠して残し、ER 図から戻っても結果の表とページの位置を消さない。ER 図は、出している間だけ描いて DB から読む。
 * 結果の件数と時間、行を省略したことは、「結果」を選んでいる間だけタブの帯の右端に置き、結果を送っても見えるようにする。
 */
export function SqlPanels({
  selected,
  onSelect,
  results,
  resultSummary,
  truncatedSummary,
  er,
}: {
  selected: "result" | "er";
  onSelect: (panel: "result" | "er") => void;
  results: ReactNode;
  resultSummary: string | undefined;
  truncatedSummary: string | undefined;
  er: ReactNode;
}) {
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["content"]}>
      <Activity mode={selected === "result" ? "visible" : "hidden"}>{results}</Activity>
      {selected === "er" && <div className={styles["er"]}>{er}</div>}
    </div>
  );
  return (
    <div
      className={styles["root"]}
      data-element="パネルのタブ"
      data-kind="操作"
      data-testid="playground-code-panel-tabs"
    >
      <Tabs
        band="subtle"
        density="compact"
        // constraint: end の有無で Tabs は帯の要素の構造を変え、フォーカスを持つタブのボタンが作り直される。包みは常に渡し、中の文だけを条件で出す
        end={
          <div className={styles["summary"]}>
            {selected === "result" && resultSummary !== undefined && (
              <>
                <p data-sql-result-summary="">{resultSummary}</p>
                {truncatedSummary !== undefined && <p>{truncatedSummary}</p>}
              </>
            )}
          </div>
        }
        items={[
          { id: "result", label: "結果", content },
          { id: "er", label: "ER 図", content },
        ]}
        label="結果、ER 図"
        onSelect={(id) => onSelect(id === "er" ? "er" : "result")}
        panel="flush"
        selectedId={selected}
        toastAvoid="bottom"
      />
    </div>
  );
}
