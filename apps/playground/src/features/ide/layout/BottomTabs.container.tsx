import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

import { useSelection } from "../state/useRuntimeContext";
import type { BottomTab } from "../state/selection.logic";
import styles from "./BottomTabs.module.css";

type Panes = {
  /** プレビューのパネル。上下の配置だけで渡し、先頭のタブにする。 */
  preview?: ReactNode;
  /** ログ、コンソール、ネットワークをまとめたパネル。 */
  log: ReactNode;
  terminal: ReactNode;
  /** SQL のパネル。`runtimes` で `sql` を選び、プロジェクトが DB を使うときだけ渡す。 */
  sql?: ReactNode;
  /** ER 図のパネル。sql と一緒に渡す。 */
  er?: ReactNode;
  /** 選んでいないときに開くタブ。`runtimes` の先頭の値で決める。 */
  initial: BottomTab;
};

/**
 * 下のパネルの、プレビュー、ログ、ターミナル、SQL、ER 図を切り替えるタブ。
 * プレビューは `hidden` 属性で隠し、ほかの選んでいないタブのパネルは Activity で隠す。隠している間の記録は store が持つ。
 * ターミナルのエンジンは、隠すと Effect の後始末で破棄され、見せると作り直して出力の記録を書き直す。スクロールの位置と選択は残らない。
 */
export function BottomTabs({ preview, log, terminal, sql, er, initial }: Panes) {
  const { selection, dispatch } = useSelection();
  const panes: { id: BottomTab; label: string; node: ReactNode }[] = [
    ...(preview === undefined
      ? []
      : [{ id: "preview" as const, label: "プレビュー", node: preview }]),
    { id: "log", label: "ログ", node: log },
    { id: "terminal", label: "ターミナル", node: terminal },
    ...(sql === undefined ? [] : [{ id: "sql" as const, label: "SQL", node: sql }]),
    ...(er === undefined ? [] : [{ id: "er" as const, label: "ER 図", node: er }]),
  ];
  const chosen = selection.bottom ?? initial;
  const selected = panes.some(({ id }) => id === chosen) ? chosen : initial;
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["content"]}>
      {panes.map(({ id, node }) =>
        // constraint: Activity で隠すと PortFrame の後始末が走り、iframe が残っていても中継が切れる
        id === "preview" ? (
          <div className={styles["preview"]} hidden={selected !== id} key={id}>
            {node}
          </div>
        ) : (
          <Activity key={id} mode={selected === id ? "visible" : "hidden"}>
            {node}
          </Activity>
        ),
      )}
    </div>
  );
  return (
    <div
      className={styles["root"]}
      data-element="パネルのタブ"
      data-kind="操作"
      data-bottom-tabs=""
      data-testid="playground-code-panel-tabs"
    >
      <Tabs
        band="subtle"
        density="compact"
        items={panes.map(({ id, label }) => ({ id, label, content }))}
        label={panes.map(({ label }) => label).join("、")}
        onSelect={(id) => {
          const tab = panes.find((pane) => pane.id === id)?.id;
          if (tab !== undefined) dispatch({ type: "select-bottom", tab });
        }}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
