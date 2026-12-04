import { TerminalFrame } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useRuntime } from "./context";
import { LogTerminalView } from "./LogTerminalView";
import { bootFailureMessage } from "./messages";
import { colorScheme } from "./terminal-theme";

/** ログのペイン。起動のコマンドと npm の出力を出た順に 1 つの端末に出し、最後の行でシェルにコマンドを入力できる。 */
export function LogPane() {
  const { log, reason } = useRuntime();
  const themeName = useSyncExternalStore(colorScheme.subscribe, colorScheme.getSnapshot);
  return (
    <div className="flex min-h-0 flex-1 flex-col *:flex-1" data-testid="playground-code-log">
      <TerminalFrame
        state={
          reason === undefined
            ? undefined
            : { kind: "error", title: "端末を開けません", message: bootFailureMessage(reason) }
        }
        themeName={themeName}
      >
        {(theme) => log && <LogTerminalView log={log} theme={theme} />}
      </TerminalFrame>
    </div>
  );
}
