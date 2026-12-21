import "@xterm/xterm/css/xterm.css";

import { Button, TerminalKeyBar, type VsCodeTheme } from "@fukuemon/ui";

import type { LogTerminal } from "./log-terminal.adapter";
import { pasteFailedMessage, terminalTextHint } from "./messages.logic";
import { useLogTerminal } from "./useLogTerminal";

const canReadClipboard = () => typeof globalThis.navigator?.clipboard?.readText === "function";

/**
 * ログの端末の描画。端末は useLogTerminal がつなぎ、この部品は端末の面、補助のキーの行、文字の面を並べる。
 * 触る端末では、下に補助のキーの行を出し、「選択」で出力を長押しで選べる文字の面に切り替える。
 */
export function LogTerminalView({
  log,
  theme,
  onInput,
}: {
  log: LogTerminal;
  theme: VsCodeTheme;
  /** 端末に送る全ての入力（キーボード、補助のキーの行、貼り付け）を、送る前に受ける。 */
  onInput?: (data: string) => void;
}) {
  const {
    parentRef,
    textRef,
    text,
    modifiers,
    pasteFailed,
    sendKey,
    paste,
    openText,
    closeText,
    changeModifiers,
  } = useLogTerminal({ log, theme, onInput });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={text === undefined ? "min-h-0 flex-1 overflow-hidden p-2" : "hidden"}
        ref={parentRef}
      />
      {text === undefined ? (
        <TerminalKeyBar
          message={pasteFailed ? pasteFailedMessage : undefined}
          modifiers={modifiers}
          onKey={sendKey}
          onModifiersChange={changeModifiers}
          onPaste={canReadClipboard() ? paste : undefined}
          onSelect={openText}
          testIds={{
            bar: "playground-code-terminal-keys",
            select: "playground-code-terminal-key-select",
            paste: "playground-code-terminal-key-paste",
            ctrl: "playground-code-terminal-key-ctrl",
            alt: "playground-code-terminal-key-alt",
            shift: "playground-code-terminal-key-shift",
            message: "playground-code-terminal-paste-error",
          }}
        />
      ) : (
        <>
          <pre
            aria-label="端末の出力の文字"
            className="min-h-0 flex-1 overflow-auto p-2 break-all whitespace-pre-wrap select-text"
            data-testid="playground-code-terminal-text"
            ref={textRef}
          >
            {text}
          </pre>
          <div className="flex shrink-0 items-center gap-2 border-t border-border bg-surface-pane-subtle px-3 py-1">
            <p className="min-w-0 flex-1 font-sans text-label-compact text-text-secondary">
              {terminalTextHint}
            </p>
            <Button
              data-testid="playground-code-terminal-text-close"
              onClick={closeText}
              size="XS"
              variant="secondary"
            >
              端末に戻る
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
