import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode, Suspense } from "react";

import { useConsoleCount } from "../devtools/ConsolePane.container";
import { consoleTabLabel } from "../devtools/console-view.logic";
import { useSelection } from "../state/useRuntimeContext";
import { useHttpRecords } from "../devtools/HttpPane.container";
import { httpTabLabel } from "../session/messages.logic";
import type { BottomTab } from "../state/selection.logic";
import styles from "./BottomTabs.module.css";

type Panes = {
  /** ログのパネル。狭い配置では下のタブに出すので渡さない。 */
  log?: ReactNode;
  terminal: ReactNode;
  consolePane: ReactNode;
  http: ReactNode;
  /** SQL のパネル。`runtimes` で `sql` を選び、プロジェクトが DB を使うときだけ渡す。 */
  sql?: ReactNode;
  /** ER 図のパネル。sql と一緒に渡す。 */
  er?: ReactNode;
  /** タブの並びの右端に置く操作（「実行環境を起動し直す」）。 */
  actions?: ReactNode;
  /** 選んでいないときに開くタブ。`runtimes` の先頭の値で決める。 */
  initial: BottomTab;
  /**
   * panel は、広い配置の下のパネルのタブで、コンソールとネットワークに件数を添える。
   * switch は、狭い配置のターミナルのタブの中の「ターミナルの切り替え」で、件数を添えず、ログを含まない。
   */
  variant?: "panel" | "switch";
};
/** 件数を添える前のタブの名前。 */
const TAB_NAMES: Partial<Record<BottomTab, string>> = {
  console: "コンソール",
  http: "ネットワーク",
};

type Counts = { consoleCount: number; httpCount: number };

/**
 * 下のパネルの、ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図を切り替えるタブ。狭い配置では、ターミナルのタブの中で、コンソール、ネットワーク、ターミナルを切り替える。
 * 選んでいないタブのパネルは Activity で隠す。隠している間の記録は store が持つ。
 * ターミナルのエンジンは、隠すと Effect の後始末で破棄され、見せると作り直して出力の記録を書き直す。スクロールの位置と選択は残らない。
 * コンソールとネットワークのタブの文には記録の件数を添え、ログを見ている間も記録が届いたことが分かるようにする。起動を待つ間は件数を添えない。
 */
export function BottomTabs(panes: Panes) {
  if (panes.variant === "switch")
    return <BottomTabsView {...panes} consoleCount={0} httpCount={0} />;
  return (
    <Suspense fallback={<BottomTabsView {...panes} consoleCount={0} httpCount={0} />}>
      <CountedBottomTabs {...panes} />
    </Suspense>
  );
}

function CountedBottomTabs(panes: Panes) {
  const http = useHttpRecords();
  const consoleCount = useConsoleCount();
  return <BottomTabsView {...panes} consoleCount={consoleCount} httpCount={http.records.length} />;
}

function BottomTabsView({
  log,
  terminal,
  consolePane,
  http,
  sql,
  er,
  actions,
  initial,
  variant = "panel",
  consoleCount,
  httpCount,
}: Panes & Counts) {
  const { selection, dispatch } = useSelection();
  const panes: { id: BottomTab; label: string; node: ReactNode }[] = [
    ...(log === undefined ? [] : [{ id: "log" as const, label: "ログ", node: log }]),
    { id: "console", label: consoleTabLabel(consoleCount), node: consolePane },
    { id: "http", label: httpTabLabel(httpCount), node: http },
    { id: "terminal", label: "ターミナル", node: terminal },
    ...(sql === undefined ? [] : [{ id: "sql" as const, label: "SQL", node: sql }]),
    ...(er === undefined ? [] : [{ id: "er" as const, label: "ER 図", node: er }]),
  ];
  const chosen = selection.bottom ?? initial;
  const selected = panes.some(({ id }) => id === chosen) ? chosen : initial;
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["content"]}>
      {panes.map(({ id, node }) => (
        <Activity key={id} mode={selected === id ? "visible" : "hidden"}>
          {node}
        </Activity>
      ))}
    </div>
  );
  return (
    <div
      className={styles["root"]}
      data-element={variant === "switch" ? "ターミナルの切り替え" : "パネルのタブ"}
      data-kind="操作"
      data-bottom-tabs={variant === "panel" ? "" : undefined}
      data-testid={
        variant === "switch" ? "playground-code-terminal-switch" : "playground-code-panel-tabs"
      }
    >
      <Tabs
        band="subtle"
        density="compact"
        items={panes.map(({ id, label }) => ({ id, label, content }))}
        label={
          variant === "switch"
            ? "ターミナルの切り替え"
            : panes.map(({ id, label }) => TAB_NAMES[id] ?? label).join("、")
        }
        onSelect={(id) => {
          const tab = panes.find((pane) => pane.id === id)?.id;
          if (tab !== undefined) dispatch({ type: "select-bottom", tab });
        }}
        end={actions}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
