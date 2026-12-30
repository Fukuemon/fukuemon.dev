import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode } from "react";

import { useLogPanels } from "./LogGroup.container";
import { useSelection } from "../state/useRuntimeContext";
import type { BottomTab, LogTab } from "../state/selection.logic";
import styles from "./BottomTabs.module.css";

/** 段に並ぶタブ。「ログ」の中の 3 つは、下のパネルの「ログ」を分けたもの。 */
type PanelTab = Exclude<BottomTab, "log"> | LogTab;

type Panes = {
  /** プレビューのパネル。上下の配置だけで渡し、先頭のタブにする。 */
  preview?: ReactNode;
  /** ネットワークの一覧と詳細の並べ方。 */
  orientation?: "horizontal" | "vertical";
  /** 値が変わると、選んだタブが段の外に隠れているときに見える位置へ送る。 */
  revealKey?: number;
  terminal: ReactNode;
  /** SQL のパネル。`runtimes` で `sql` を選び、プロジェクトが DB を使うときだけ渡す。 */
  sql?: ReactNode;
  /** ER 図のパネル。sql と一緒に渡す。 */
  er?: ReactNode;
  /** 選んでいないときに開くタブ。`runtimes` の先頭の値で決める。 */
  initial: BottomTab;
};

/**
 * 下のパネルの、プレビュー、ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図を切り替えるタブ。
 * ログ、コンソール、ネットワークのどれかを選んでいることは下のパネルの「ログ」の選択と「ログ」の中の選択の 2 つで持ち、狭い配置の「ログ」と共通にする。
 * コンソールとネットワークのタブの文には記録の件数を添える。
 * プレビューは `hidden` 属性で隠し、ほかの選んでいないタブのパネルは Activity で隠す。隠している間の記録は store が持つ。
 * ターミナルのエンジンは、隠すと Effect の後始末で破棄され、見せると作り直して出力の記録を書き直す。スクロールの位置と選択は残らない。
 */
export function BottomTabs({ preview, orientation, revealKey, terminal, sql, er, initial }: Panes) {
  const { selection, dispatch } = useSelection();
  const { panels: logPanels, counter } = useLogPanels(orientation);
  const panes: { id: PanelTab; name: string; label: string; node: ReactNode }[] = [
    ...(preview === undefined
      ? []
      : [{ id: "preview" as const, name: "プレビュー", label: "プレビュー", node: preview }]),
    ...logPanels,
    { id: "terminal", name: "ターミナル", label: "ターミナル", node: terminal },
    ...(sql === undefined ? [] : [{ id: "sql" as const, name: "SQL", label: "SQL", node: sql }]),
    ...(er === undefined ? [] : [{ id: "er" as const, name: "ER 図", label: "ER 図", node: er }]),
  ];
  const chosen = selection.bottom ?? initial;
  const bottom = panes.some(({ id }) => id === chosen) ? chosen : initial;
  const selected: PanelTab = bottom === "log" ? (selection.logTab ?? "log") : bottom;
  const select = (tab: PanelTab) => {
    if (tab === "console" || tab === "http" || tab === "log") {
      dispatch({ type: "select-log", tab });
      dispatch({ type: "select-bottom", tab: "log" });
    } else dispatch({ type: "select-bottom", tab });
  };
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
      {counter}
      <Tabs
        band="subtle"
        density="compact"
        items={panes.map(({ id, label }) => ({ id, label, content }))}
        label={panes.map(({ name }) => name).join("、")}
        onSelect={(id) => {
          const tab = panes.find((pane) => pane.id === id)?.id;
          if (tab !== undefined) select(tab);
        }}
        panel="flush"
        revealKey={revealKey}
        selectedId={selected}
      />
    </div>
  );
}
