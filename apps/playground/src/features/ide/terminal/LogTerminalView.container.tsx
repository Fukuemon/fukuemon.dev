import "@xterm/xterm/css/xterm.css";

import { Button, TerminalKeyBar, type VsCodeTheme } from "@fukuemon/ui";

import type { LogTerminal } from "../session/launch/log-terminal.adapter";
import { pasteFailedMessage, terminalTextHint } from "../session/messages.logic";
import { useLogTerminal } from "./useLogTerminal";
import styles from "./LogTerminalView.module.css";

const canReadClipboard = () => typeof globalThis.navigator?.clipboard?.readText === "function";

/**
 * ログの端末の描画。端末は useLogTerminal がつなぎ、この部品は端末の面、補助のキーの行、文字の面を並べる。
 * 触る端末では、下に補助のキーの行を出し、「選択」で出力を長押しで選べる文字の面に切り替える。
 */
export function LogTerminalView({
  log,
  theme,
  onInput,
  idleHint,
}: {
  log: LogTerminal;
  theme: VsCodeTheme;
  /** 端末に送る全ての入力（キーボード、補助のキーの行、貼り付け）を、送る前に受ける。 */
  onInput?: ((data: string) => void) | undefined;
  /** 記事の枠でまだ起動していないとき、最初の行に薄い色で出す案内。 */
  idleHint?: string | undefined;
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
  } = useLogTerminal({ log, theme, onInput, idleHint });

  return (
    <div className={styles["root"]}>
      <div className={text === undefined ? styles["terminal"] : styles["hidden"]} ref={parentRef} />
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
          marks={{
            bar: { "data-element": "補助のキーの行", "data-kind": "操作" },
            select: { "data-element": "「選択」ボタン", "data-kind": "操作" },
            paste: { "data-element": "「貼り付け」ボタン", "data-kind": "操作" },
            ctrl: { "data-element": "「Ctrl」ボタン", "data-kind": "操作" },
            alt: { "data-element": "「Alt」ボタン", "data-kind": "操作" },
            shift: { "data-element": "「Shift」ボタン", "data-kind": "操作" },
            message: { "data-element": "貼り付けの失敗の文" },
          }}
        />
      ) : (
        <>
          <pre
            aria-label="端末の出力の文字"
            className={styles["text"]}
            data-element="文字の面"
            data-testid="playground-code-terminal-text"
            ref={textRef}
          >
            {text}
          </pre>
          <div className={styles["textBar"]} data-toast-avoid="bottom">
            <p className={styles["hint"]}>{terminalTextHint}</p>
            <Button
              data-element="「端末に戻る」ボタン"
              data-kind="操作"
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
