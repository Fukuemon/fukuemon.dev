import "@xterm/xterm/css/xterm.css";

import { Button, TerminalKeyBar, type VsCodeTheme } from "@fukuemon/ui";
import { useState } from "react";

import type { ShellTerminal } from "../session/launch/log-terminal.adapter";
import { pasteFailedMessage, terminalLeaveHint, terminalTextHint } from "../session/messages.logic";
import { useShellTerminal } from "./useShellTerminal";
import styles from "./TerminalView.module.css";

const canReadClipboard = () => typeof globalThis.navigator?.clipboard?.readText === "function";

/**
 * シェルの端末の描画。端末は useShellTerminal がつなぎ、この部品は端末の面、補助のキーの行、文字の面を並べる。
 * 触る端末では、下に補助のキーの行を出し、「選択」で出力を長押しで選べる文字の面に切り替える。
 */
export function TerminalView({
  shell,
  theme,
  onInput,
  idleHint,
}: {
  shell: ShellTerminal;
  theme: VsCodeTheme;
  /** 端末に送る全ての入力（キーボード、補助のキーの行、貼り付け）を、送る前に受ける。 */
  onInput?: ((data: string) => boolean | void) | undefined;
  /** 記事の枠でまだ起動していないとき、最初の行に控えめな文字の色で出す案内。 */
  idleHint?: string | undefined;
}) {
  const [focused, setFocused] = useState(false);
  const {
    isMac,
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
  } = useShellTerminal({ shell, theme, onInput, idleHint });

  return (
    <div className={styles["root"]}>
      <div
        className={text === undefined ? styles["screen"] : styles["hidden"]}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (!currentTarget.contains(relatedTarget)) setFocused(false);
        }}
        onFocus={() => setFocused(true)}
      >
        {/* constraint: 行は常に空ける。文の出し入れで高さが変わると、端末の行の数が変わる */}
        <p
          aria-hidden={focused ? undefined : true}
          className={styles["leave"]}
          data-testid="playground-code-terminal-leave-hint"
        >
          {focused ? terminalLeaveHint(isMac) : null}
        </p>
        <div className={styles["inset"]} data-float-inset>
          <div className={styles["terminal"]} ref={parentRef} />
        </div>
      </div>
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
            aria-label="ターミナルの出力"
            className={styles["text"]}
            data-float-inset
            data-element="文字の面"
            data-testid="playground-code-terminal-text"
            ref={textRef}
          >
            {text}
          </pre>
          <div className={styles["textBar"]} data-toast-avoid="bottom">
            <p className={styles["hint"]}>{terminalTextHint}</p>
            <Button
              data-element="「ターミナルに戻る」ボタン"
              data-kind="操作"
              data-testid="playground-code-terminal-text-close"
              onClick={closeText}
              size="XS"
              variant="secondary"
            >
              ターミナルに戻る
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
