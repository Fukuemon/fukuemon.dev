import { SplitPane } from "@fukuemon/ui";

import { ToastHost } from "../../shared/notices/ToastHost";
import { BottomTabs } from "./BottomTabs.container";
import { ConsolePane, consoleFallback } from "./ConsolePane.container";
import { EditorPane, editorFallback } from "./EditorPane.container";
import { ErPane, erFallback } from "./ErPane.container";
import { FilesPane, sidebarFilesFallback } from "./FilesPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "./LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "./PreviewPane.container";
import { PreviewPending } from "./PreviewPending.container";
import { RestartButton } from "./RestartButton.container";
import type { BottomTab } from "./selection.logic";
import type { NodeSession } from "./session.adapter";
import { SqlPane, sqlFallback } from "./SqlPane.container";
import styles from "./WidePanes.module.css";

/** PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、SQL、ER 図）を並べ、仕切りで幅と高さを変える。 */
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
                  <ToastHost>
                    <Pane fallback={<PreviewPending />}>
                      <PreviewPane />
                    </Pane>
                  </ToastHost>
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
