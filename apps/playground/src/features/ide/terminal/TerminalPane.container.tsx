import { TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useInstallWarning, useRuntime, useStartup } from "../state/useRuntimeContext";
import { TERMINAL_IDLE_HINT, bootFailureMessage } from "../session/messages.logic";
import { colorScheme } from "./color-scheme.adapter";
import styles from "./Pane.module.css";
import { TerminalView } from "./TerminalView.container";

/** ターミナルのペイン。シェルの出力を出し、コマンドを入力できる。 */
export function TerminalPane() {
  const { embedded, terminal, reason } = useRuntime();
  const startup = useStartup();
  const installWarning = useInstallWarning();
  const themeName = useSyncExternalStore(colorScheme.subscribe, colorScheme.getSnapshot);
  const idleHint = embedded && startup.kind === "idle" ? TERMINAL_IDLE_HINT : undefined;
  return (
    <div
      className={styles["root"]}
      data-element="ターミナル"
      data-kind="入力"
      data-testid="playground-code-terminal"
    >
      <div className={styles["body"]}>
        <TerminalFrame
          state={
            reason === undefined
              ? undefined
              : { kind: "error", title: "端末を開けません", message: bootFailureMessage(reason) }
          }
          themeName={themeName}
        >
          {(theme) =>
            terminal && (
              <TerminalView
                idleHint={idleHint}
                onInput={(data) => installWarning.read(terminal, data)}
                shell={terminal}
                theme={theme}
              />
            )
          }
        </TerminalFrame>
      </div>
    </div>
  );
}
