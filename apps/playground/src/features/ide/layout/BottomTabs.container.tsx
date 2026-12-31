import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode, useLayoutEffect, useRef } from "react";

import { useLogPanels } from "./LogGroup.container";
import { errorCountLabel } from "../session/messages.logic";
import { useSelection } from "../state/useRuntimeContext";
import type { BottomTab, LogTab } from "../state/selection.logic";
import type { BottomCollapse } from "./useBottomCollapse";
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
  /** 渡すと、タブの列の右に、パネルを畳む操作と、畳んでいる間のエラーの件数を出す。 */
  collapse?: BottomCollapse;
  /** 選んだタブを、段の中で見える位置へ送り直すときに呼ぶ。 */
  onReveal?: () => void;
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
 * 畳んでいる間は、どのタブにも選択中の印を出さず、全部のパネルを隠す。タブを選ぶと開く。
 * 件数を押して開いたときは、ログかコンソールをいちばん新しい行まで送る。タブを選んで開いたときは、読み返しの位置を保つ。
 * ターミナルのエンジンは、隠すと Effect の後始末で破棄され、見せると作り直して出力の記録を書き直す。スクロールの位置と選択は残らない。
 */
export function BottomTabs({
  preview,
  orientation,
  revealKey,
  collapse,
  onReveal,
  terminal,
  sql,
  er,
  initial,
}: Panes) {
  const { selection, dispatch } = useSelection();
  const collapsed = collapse?.collapsed === true;
  const rootRef = useRef<HTMLDivElement>(null);
  const opensFromCount = useRef(false);
  // constraint: 件数のボタンは開くと消えるので、開いたタブが描かれた後にフォーカスを移す
  useLayoutEffect(() => {
    if (!opensFromCount.current || collapsed) return;
    opensFromCount.current = false;
    const root = rootRef.current;
    root?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    // constraint: ログとコンソールは、上へ戻していると末尾を追わない。scroll の通知をすぐに送り、後から描く行も追わせる
    for (const rows of root?.querySelectorAll('[role="log"], [aria-label="ログの行"]') ?? []) {
      rows.scrollTop = rows.scrollHeight;
      rows.dispatchEvent(new Event("scroll"));
    }
  });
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
    if (collapsed) collapse.expand();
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
          <Activity key={id} mode={!collapsed && selected === id ? "visible" : "hidden"}>
            {node}
          </Activity>
        ),
      )}
    </div>
  );
  const actions = collapse && (
    <span className={styles["actions"]}>
      {collapse.errorCount > 0 && (
        <button
          className={styles["errors"]}
          data-element="エラーの件数"
          data-focus-ring="inset"
          data-kind="操作"
          data-testid="playground-code-panel-errors"
          onClick={() => {
            opensFromCount.current = true;
            select(collapse.lastError === "console" ? "console" : "log");
            onReveal?.();
          }}
          type="button"
        >
          <span aria-hidden="true">✕</span>
          {errorCountLabel(collapse.errorCount)}
        </button>
      )}
      <button
        aria-expanded={!collapsed}
        className={styles["fold"]}
        data-element="「畳む」ボタン"
        data-focus-ring="inset"
        data-kind="操作"
        data-testid="playground-code-panel-fold"
        onClick={collapse.toggle}
        type="button"
      >
        <span aria-hidden="true">{collapsed ? "▲" : "▼"}</span>
        {collapsed ? "開く" : "畳む"}
      </button>
    </span>
  );
  return (
    <div
      ref={rootRef}
      data-collapsed={collapsed || undefined}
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
        end={actions}
        hideSelection={collapsed}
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
