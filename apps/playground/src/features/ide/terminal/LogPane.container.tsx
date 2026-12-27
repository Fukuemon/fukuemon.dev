import { TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useInstallWarning, useRuntime, useStartup } from "../state/useRuntimeContext";
import { LogTerminalView } from "./LogTerminalView.container";
import { TERMINAL_IDLE_HINT, bootFailureMessage } from "../session/messages.logic";
import { colorScheme } from "./color-scheme.adapter";
import styles from "./LogPane.module.css";

/** 読み込みを待つ間の、ログの端末。 */
export const terminalFallback = (
  <TerminalFrame state={{ kind: "pending" }}>{() => null}</TerminalFrame>
);

/**
 * ログのペイン。起動のコマンドと npm の出力を出た順に 1 つの端末に出し、最後の行でシェルにコマンドを入力できる。
 */
export function LogPane() {
  const { embedded, log, reason } = useRuntime();
  const startup = useStartup();
  const installWarning = useInstallWarning();
  const themeName = useSyncExternalStore(colorScheme.subscribe, colorScheme.getSnapshot);
  const idleHint = embedded && startup.kind === "idle" ? TERMINAL_IDLE_HINT : undefined;
  return (
    <div className={styles["root"]} data-element="ログ" data-testid="playground-code-log">
      <div className={styles["terminal"]}>
        <TerminalFrame
          state={
            reason === undefined
              ? undefined
              : { kind: "error", title: "端末を開けません", message: bootFailureMessage(reason) }
          }
          themeName={themeName}
        >
          {(theme) =>
            log && (
              <LogTerminalView
                idleHint={idleHint}
                log={log}
                onInput={(data) => installWarning.read(log, data)}
                theme={theme}
              />
            )
          }
        </TerminalFrame>
      </div>
    </div>
  );
}
