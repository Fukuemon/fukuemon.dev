import { SplitPane } from "@fukuemon/ui";

import { BottomTabs } from "./BottomTabs.container";
import { ConsolePane, consoleFallback } from "../devtools/ConsolePane.container";
import { EditorPane, editorFallback } from "../editor/EditorPane.container";
import { ErPane, erFallback } from "../sql/ErPane.container";
import { FilesPane, sidebarFilesFallback } from "../files/FilesPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "../terminal/LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewPending } from "../preview/PreviewPending.container";
import { RestartButton } from "../controls/RestartButton.container";
import { TerminalPane } from "../terminal/TerminalPane.container";
import type { BottomTab } from "../state/selection.logic";
import type { NodeSession } from "../session/session.adapter";
import { SqlPane, sqlFallback } from "../sql/SqlPane.container";
import styles from "./WidePanes.module.css";

/** PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図）を並べ、仕切りで幅と高さを変える。 */
export function WidePanes({
  session,
  sql,
  initialBottom,
}: {
  session: NodeSession;
  sql: boolean;
  initialBottom: BottomTab;
}) {
  return (
    <div className={styles["root"]}>
      <SplitPane
        defaultSize={220}
        label="ファイルのツリーの幅"
        primary={
          <Pane fallback={sidebarFilesFallback}>
            <FilesPane sidebar />
          </Pane>
        }
        unit="px"
        secondary={
          <SplitPane
            defaultSize={58}
            label="端末の高さ"
            orientation="vertical"
            primary={
              <SplitPane
                label="エディタとプレビューの幅"
                primary={
                  <Pane editorFocusRing fallback={editorFallback}>
                    <EditorPane breadcrumbs />
                  </Pane>
                }
                secondary={
                  <Pane fallback={<PreviewPending />}>
                    <PreviewPane />
                  </Pane>
                }
              />
            }
            secondary={
              <BottomTabs
                actions={<RestartButton session={session} />}
                consolePane={
                  <Pane fallback={consoleFallback}>
                    <ConsolePane />
                  </Pane>
                }
                http={<HttpPanes />}
                initial={initialBottom}
                log={
                  <Pane fallback={terminalFallback}>
                    <LogPane />
                  </Pane>
                }
                terminal={
                  <Pane fallback={terminalFallback}>
                    <TerminalPane />
                  </Pane>
                }
                {...(sql && {
                  sql: (
                    <Pane editorFocusRing fallback={sqlFallback}>
                      <SqlPane tables="toggle" />
                    </Pane>
                  ),
                  er: (
                    <Pane fallback={erFallback}>
                      <ErPane />
                    </Pane>
                  ),
                })}
              />
            }
          />
        }
      />
    </div>
  );
}
