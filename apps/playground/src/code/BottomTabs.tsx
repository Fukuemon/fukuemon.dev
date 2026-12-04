import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode, Suspense } from "react";

import { useConsoleCount } from "./ConsolePane";
import { consoleTabLabel } from "./console-view";
import { useSelection } from "./context";
import { useHttpRecords } from "./HttpPane";
import { httpTabLabel } from "./messages";
import type { BottomTab } from "./selection";

type Panes = {
  log: ReactNode;
  consolePane: ReactNode;
  http: ReactNode;
  /** SQL のパネル。`runtimes` で `sql` を選び、プロジェクトが DB を使うときだけ渡す。 */
  sql?: ReactNode;
  /** タブの並びの右端に置く操作（「実行環境を起動し直す」）。 */
  actions?: ReactNode;
  /** 選んでいないときに開くタブ。`runtimes` の先頭の値で決める。 */
  initial: BottomTab;
  /**
   * panel は、広い配置の下のパネルのタブで、コンソールとネットワークに件数を添える。
   * switch は、狭い配置のターミナルのタブの中の「ターミナルの切り替え」で、件数を添えない。
   */
  variant?: "panel" | "switch";
};
type Counts = { consoleCount: number; httpCount: number };

/**
 * 下のパネルの、ログ、コンソール、ネットワーク、SQL を切り替えるタブ。狭い配置では、ターミナルのタブの中で、ログ、コンソール、ネットワークを切り替える。
 * 選んでいないタブのパネルは Activity で隠す。隠している間の記録は store が持つ。
 * ログの端末のエンジンは、隠すと Effect の後始末で破棄され、見せると作り直して出力の記録を書き直す。スクロールの位置と選択は残らない。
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
  consolePane,
  http,
  sql,
  actions,
  initial,
  variant = "panel",
  consoleCount,
  httpCount,
}: Panes & Counts) {
  const { selection, dispatch } = useSelection();
  const chosen = selection.bottom ?? initial;
  const selected = chosen === "sql" && sql === undefined ? "log" : chosen;
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className="flex min-h-0 flex-1 flex-col *:min-h-0 *:flex-1">
      <Activity mode={selected === "log" ? "visible" : "hidden"}>{log}</Activity>
      <Activity mode={selected === "console" ? "visible" : "hidden"}>{consolePane}</Activity>
      <Activity mode={selected === "http" ? "visible" : "hidden"}>{http}</Activity>
      {sql !== undefined && (
        <Activity mode={selected === "sql" ? "visible" : "hidden"}>{sql}</Activity>
      )}
    </div>
  );
  return (
    <div
      // タブの帯は、画面仕様書の .fig のとおり、ペインの面の上の薄い面にする。上の罫は仕切り、下の罫はタブの並びが引く
      className="relative flex size-full min-h-0 flex-col bg-surface-pane [&>div>div>[role=tablist]]:px-1"
      data-testid={
        variant === "switch" ? "playground-code-terminal-switch" : "playground-code-panel-tabs"
      }
    >
      <Tabs
        band="subtle"
        density="compact"
        items={[
          { id: "log", label: "ログ", content },
          { id: "console", label: consoleTabLabel(consoleCount), content },
          { id: "http", label: httpTabLabel(httpCount), content },
          ...(sql === undefined ? [] : [{ id: "sql", label: "SQL", content }]),
        ]}
        label={
          variant === "switch"
            ? "ターミナルの切り替え"
            : sql === undefined
              ? "ログ、コンソール、ネットワーク"
              : "ログ、コンソール、ネットワーク、SQL"
        }
        onSelect={(id) => dispatch({ type: "select-bottom", tab: id as BottomTab })}
        end={actions}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
