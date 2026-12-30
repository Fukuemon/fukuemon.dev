import { Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode, Suspense, useLayoutEffect, useState } from "react";

import { ConsolePane, consoleFallback, useConsoleCount } from "../devtools/ConsolePane.container";
import { consoleTabLabel } from "../devtools/console-view.logic";
import { useHttpRecords } from "../devtools/HttpPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "../terminal/LogPane.container";
import { Pane } from "./Pane.container";
import { httpTabLabel } from "../session/messages.logic";
import type { LogTab } from "../state/selection.logic";
import { useSelection } from "../state/useRuntimeContext";
import styles from "./LogGroup.module.css";

type Props = {
  /** ネットワークの一覧と詳細の並べ方。縦の狭い配置では上下にする。 */
  orientation?: "horizontal" | "vertical";
};

type Counts = { consoleCount: number; httpCount: number };

const NO_COUNTS: Counts = { consoleCount: 0, httpCount: 0 };

/** 記録の件数を読んで知らせる。何も描かない。起動を待つ間は、件数を 0 に戻す。 */
function LogCounts({ onChange }: { onChange: (counts: Counts) => void }) {
  // constraint: 確定の間にここが起動を待つと、件数が一度消える
  const http = useHttpRecords({ keepsInput: true });
  const consoleCount = useConsoleCount();
  const httpCount = http.records.length;
  useLayoutEffect(() => {
    onChange({ consoleCount, httpCount });
    // constraint: 起動を待つ間、Suspense はこの後始末を呼ぶ
    return () => onChange(NO_COUNTS);
  }, [consoleCount, httpCount, onChange]);
  return null;
}

/** ログ、コンソール、ネットワークの 1 つ分。`name` は件数を除いた名前で、`label` はタブに出す文。 */
type LogPanelItem = { id: LogTab; name: string; label: string; node: ReactNode };

/**
 * ログ、コンソール、ネットワークのパネルと、件数を添えたタブの文を返す。起動を待つ間は件数を添えない。
 * counter は件数を読む要素で、呼ぶ側が、タブの列と選んでいないパネルを隠す Activity の外に置く。
 *
 * @param orientation - ネットワークの一覧と詳細の並べ方。縦の狭い配置では上下にする
 */
export function useLogPanels(orientation: "horizontal" | "vertical" = "horizontal") {
  const [{ consoleCount, httpCount }, setCounts] = useState(NO_COUNTS);
  const panels: LogPanelItem[] = [
    {
      id: "log",
      name: "ログ",
      label: "ログ",
      node: (
        <LogFace>
          <Pane fallback={terminalFallback}>
            <LogPane />
          </Pane>
        </LogFace>
      ),
    },
    {
      id: "console",
      name: "コンソール",
      label: consoleTabLabel(consoleCount),
      node: (
        <LogFace>
          <Pane fallback={consoleFallback}>
            <ConsolePane />
          </Pane>
        </LogFace>
      ),
    },
    {
      id: "http",
      name: "ネットワーク",
      label: httpTabLabel(httpCount),
      node: (
        <LogFace>
          <HttpPanes orientation={orientation} />
        </LogFace>
      ),
    },
  ];
  // constraint: 起動を待つ範囲にタブの列を含めると、起動が終わった時にタブが作り直され、フォーカスが外れる
  const counter = (
    <Suspense fallback={null}>
      <LogCounts onChange={setCounts} />
    </Suspense>
  );
  return { panels, counter };
}

/** ログ、コンソール、ネットワークのパネルの面。 */
function LogFace({ children }: { children: ReactNode }) {
  return <div className={styles["content"]}>{children}</div>;
}

/**
 * 「ログ」の中の、ログ、コンソール、ネットワークを切り替えるタブ。狭い配置の下のタブの「ログ」に置く。
 * 選んでいないタブの中身は Activity で隠す。隠している間の記録は store が持つ。
 * コンソールとネットワークのタブの文には記録の件数を添え、ログを見ている間も記録が届いたことが分かるようにする。
 */
export function LogGroup({ orientation }: Props) {
  const { panels, counter } = useLogPanels(orientation);
  const { selection, dispatch } = useSelection();
  const selected = selection.logTab ?? "log";
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className={styles["panels"]}>
      {panels.map(({ id, node }) => (
        <Activity key={id} mode={selected === id ? "visible" : "hidden"}>
          {node}
        </Activity>
      ))}
    </div>
  );
  return (
    <>
      {counter}
      <div
        className={styles["root"]}
        data-element="ログの切り替え"
        data-kind="操作"
        data-testid="playground-code-log-tabs"
      >
        <Tabs
          band="subtle"
          density="compact"
          items={panels.map(({ id, label }) => ({ id, label, content }))}
          label={panels.map(({ name }) => name).join("、")}
          onSelect={(id) => {
            const tab = panels.find((panel) => panel.id === id)?.id;
            if (tab !== undefined) dispatch({ type: "select-log", tab });
          }}
          panel="flush"
          selectedId={selected}
        />
      </div>
    </>
  );
}
