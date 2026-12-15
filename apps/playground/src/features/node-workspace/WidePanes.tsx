import { SplitPane } from "@fukuemon/ui";

import { BottomTabs } from "./BottomTabs";
import { ConsolePane, consoleFallback } from "./ConsolePane";
import { EditorPane, editorFallback } from "./EditorPane";
import { ErPane, erFallback } from "./ErPane";
import { FilesPane, sidebarFilesFallback } from "./FilesPane";
import { HttpPanes } from "./HttpPanes";
import { LogPane, terminalFallback } from "./LogPane";
import { Pane } from "./Pane";
import { PreviewPane } from "./PreviewPane";
import { PreviewPending } from "./PreviewPending";
import { RestartButton } from "./RestartButton";
import type { BottomTab } from "./selection";
import type { NodeSession } from "./session";
import { SqlPane, sqlFallback } from "./SqlPane";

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
    <div className="min-h-0 flex-1">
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
