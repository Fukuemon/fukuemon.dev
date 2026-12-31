import { TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useRuntime } from "../state/useRuntimeContext";
import { bootFailureMessage } from "../session/messages.logic";
import { colorScheme } from "./color-scheme.adapter";
import { LogView } from "./LogView.container";
import styles from "./Pane.module.css";

/** 読み込みを待つ間の、ログ。 */
export const logFallback = (
  <TerminalFrame state={{ kind: "pending" }} title="ログ">
    {() => null}
  </TerminalFrame>
);

/** ログのペイン。起動のコマンドと npm の出力を、時刻を付けて 1 行ずつ出す。入力は受けない。 */
export function LogPane() {
  const { log, reason } = useRuntime();
  const themeName = useSyncExternalStore(colorScheme.subscribe, colorScheme.getSnapshot);
  return (
    <div className={styles["root"]} data-element="ログ" data-testid="playground-code-log">
      <div className={styles["body"]}>
        <TerminalFrame
          state={
            reason === undefined
              ? undefined
              : { kind: "error", title: "ログを開けません", message: bootFailureMessage(reason) }
          }
          themeName={themeName}
          title="ログ"
        >
          {(theme) => log && <LogView log={log} theme={theme} />}
        </TerminalFrame>
      </div>
    </div>
  );
}
