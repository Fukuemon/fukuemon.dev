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

/**
 * 「ログ」の中の、ログ、コンソール、ネットワークを切り替えるタブ。広い配置の下のパネルと、狭い配置の下のタブの「ログ」に置く。
 * 選んでいないタブの中身は Activity で隠す。隠している間の記録は store が持つ。
 * コンソールとネットワークのタブの文には記録の件数を添え、ログを見ている間も記録が届いたことが分かるようにする。起動を待つ間は件数を添えない。
 */
export function LogGroup(props: Props) {
  const [counts, setCounts] = useState(NO_COUNTS);
  return (
    <>
      {/* constraint: 起動を待つ範囲にタブの列を含めると、起動が終わった時にタブが作り直され、フォーカスが外れる */}
      <Suspense fallback={null}>
        <LogCounts onChange={setCounts} />
      </Suspense>
      <LogGroupView {...props} {...counts} />
    </>
  );
}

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

function LogGroupView({ orientation = "horizontal", consoleCount, httpCount }: Props & Counts) {
  const { selection, dispatch } = useSelection();
  const panes: { id: LogTab; label: string; node: ReactNode }[] = [
    {
      id: "log",
      label: "ログ",
      node: (
        <Pane fallback={terminalFallback}>
          <LogPane />
        </Pane>
      ),
    },
    {
      id: "console",
      label: consoleTabLabel(consoleCount),
      node: (
        <Pane fallback={consoleFallback}>
          <ConsolePane />
        </Pane>
      ),
    },
    {
      id: "http",
      label: httpTabLabel(httpCount),
      node: <HttpPanes orientation={orientation} />,
    },
  ];
  const selected = selection.logTab ?? "log";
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
      data-element="ログの切り替え"
      data-kind="操作"
      data-testid="playground-code-log-tabs"
    >
      <Tabs
        band="subtle"
        density="compact"
        items={panes.map(({ id, label }) => ({ id, label, content }))}
        label="ログ、コンソール、ネットワーク"
        onSelect={(id) => {
          const tab = panes.find((pane) => pane.id === id)?.id;
          if (tab !== undefined) dispatch({ type: "select-log", tab });
        }}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
