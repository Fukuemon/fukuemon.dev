import { Notice, TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useInstallWarning, useRuntime } from "./useRuntimeContext";
import { LogTerminalView } from "./LogTerminalView.container";
import {
  INSTALL_WARNING_MESSAGE,
  INSTALL_WARNING_TITLE,
  bootFailureMessage,
} from "./messages.logic";
import { colorScheme } from "./color-scheme.adapter";
import styles from "./LogPane.module.css";

/** 読み込みを待つ間の、ログの端末。 */
export const terminalFallback = (
  <TerminalFrame state={{ kind: "pending" }}>{() => null}</TerminalFrame>
);

/**
 * ログのペイン。起動のコマンドと npm の出力を出た順に 1 つの端末に出し、最後の行でシェルにコマンドを入力できる。
 * iOS と iPadOS で、訪問者が install のコマンドを打ったときは、端末の上に注意を出す。
 */
export function LogPane() {
  const { log, reason } = useRuntime();
  const installWarning = useInstallWarning();
  const themeName = useSyncExternalStore(colorScheme.subscribe, colorScheme.getSnapshot);
  return (
    <div className={styles["root"]} data-testid="playground-code-log">
      {installWarning.shown && log && (
        <div className={styles["notice"]} data-testid="playground-code-install-warning">
          <Notice density="compact" title={INSTALL_WARNING_TITLE} tone="warning">
            {INSTALL_WARNING_MESSAGE}
          </Notice>
        </div>
      )}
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
