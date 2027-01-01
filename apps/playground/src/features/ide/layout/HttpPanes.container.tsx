import { HttpExchangeDetail, HttpExchangeList, SplitPane } from "@fukuemon/ui";

import { HttpDetailPane, HttpListPane } from "../devtools/HttpPane.container";
import styles from "./HttpPanes.module.css";
import { Pane } from "./Pane.container";

/**
 * HTTP の流れのペイン。一覧と、選んだ通信の詳細を、仕切りで分けて並べる。
 * PC の配置の下のタブと横の狭い配置では左右に、縦の狭い配置では上下に並べる。
 */
export function HttpPanes({
  orientation = "horizontal",
}: {
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <SplitPane
      boundary="surface"
      label={orientation === "horizontal" ? "HTTP の一覧の幅" : "HTTP の一覧の高さ"}
      orientation={orientation}
      primary={
        <Pane
          className={orientation === "vertical" ? styles["listAboveDetail"] : undefined}
          mark={{ "data-element": "HTTP のやり取りの一覧", "data-kind": "操作" }}
          testId="playground-code-http-list"
          fallback={
            <HttpExchangeList
              actors={[]}
              exchanges={[]}
              onSelect={() => undefined}
              state={{ kind: "pending" }}
            />
          }
        >
          <HttpListPane />
        </Pane>
      }
      secondary={
        <Pane
          fallback={<HttpExchangeDetail actors={[]} state={{ kind: "pending" }} />}
          mark={{ "data-element": "HTTP のやり取りの詳細" }}
          testId="playground-code-http-detail"
        >
          <HttpDetailPane />
        </Pane>
      }
    />
  );
}
