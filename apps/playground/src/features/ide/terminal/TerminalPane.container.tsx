import { TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import {
  useCommitPendingInput,
  useInstallWarning,
  useRuntime,
  useStartup,
} from "../state/useRuntimeContext";
import { TERMINAL_IDLE_HINT, bootFailureMessage } from "../session/messages.logic";
import { colorScheme } from "./color-scheme.adapter";
import styles from "./Pane.module.css";
import { isTerminalReply } from "../session/launch/log-terminal.adapter";
import { TerminalView } from "./TerminalView.container";

/** 端末が、フォーカスが入ったか外れたかを知らせる報告。 */
const FOCUS_REPORTS: ReadonlySet<string> = new Set(["\u001B[I", "\u001B[O"]);

/** 読み込みを待つ間の、ターミナル。 */
export const terminalFallback = (
  <TerminalFrame state={{ kind: "pending" }} title="ターミナル">
    {() => null}
  </TerminalFrame>
);

/** ターミナルのペイン。シェルの出力を出し、コマンドを入力できる。 */
export function TerminalPane() {
  const { embedded, terminal, reason } = useRuntime();
  const startup = useStartup();
  const installWarning = useInstallWarning();
  const commitPending = useCommitPendingInput();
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
              : {
                  kind: "error",
                  title: "ターミナルを開けません",
                  message: bootFailureMessage(reason),
                }
          }
          themeName={themeName}
          title="ターミナル"
        >
          {(theme) =>
            terminal && (
              <TerminalView
                idleHint={idleHint}
                onInput={(data) => {
                  // constraint: 端末が自分で返したデータは訪問者の入力でないので、確定しない
                  const typed = !isTerminalReply(data) && !FOCUS_REPORTS.has(data);
                  // constraint: 確定のきっかけになった入力は、起動し直す前の端末に送らない
                  if (typed && commitPending()) return false;
                  installWarning.read(terminal, data);
                  return true;
                }}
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
