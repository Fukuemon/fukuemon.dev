import "@xterm/xterm/css/xterm.css";

import {
  Button,
  type TerminalKey,
  TerminalKeyBar,
  type TerminalModifiers,
  type VsCodeTheme,
} from "@fukuemon/ui";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { LogTerminal } from "./log-terminal";
import { pasteFailedMessage, terminalTextHint } from "./messages";
import {
  bufferText,
  hasModifiers,
  isTabFocusToggle,
  keySequence,
  noModifiers,
  pasteFromClipboard,
  pasteSequence,
  withModifiers,
} from "./terminal-keys";
import { toXtermTheme } from "./terminal-theme";

/** ペインの面の色。xterm.js は CSS の変数を読まないので、計算した値を色の値で渡す。テーマの切り替えでは、CSS の側が先に替わっている。 */
const paneBackground = (element: Element) =>
  getComputedStyle(element).getPropertyValue("--fd-color-surface-pane").trim() || undefined;

const canReadClipboard = () => typeof globalThis.navigator?.clipboard?.readText === "function";

/** 入力をログの端末に送る。端末に送る全ての入力は、ここを通して onInput にも渡す。onInput が失敗しても入力は送る。 */
const send = (log: LogTerminal, onInput: ((data: string) => void) | undefined, data: string) => {
  try {
    onInput?.(data);
  } finally {
    log.write(data);
  }
};

/**
 * ログの端末の描画。今までの出力を書いてから、追加の出力を書き、入力と端末の大きさをログの端末に渡す。
 * 触る端末では、下に補助のキーの行を出し、「選択」で出力を長押しで選べる文字の面に切り替える。
 * ログの端末が替わったら（実行環境を起動し直したら）、文字の面、貼り付けの失敗の知らせ、修飾のキーを初期に戻す。
 */
export function LogTerminalView({
  log,
  theme,
  onInput,
}: {
  log: LogTerminal;
  theme: VsCodeTheme;
  /** 端末に送る全ての入力（キーボード、補助のキーの行、貼り付け）を、送る前に受ける。 */ onInput?: (
    data: string,
  ) => void;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal>(null);
  // constraint: 端末は、ログの端末ごとに 1 度だけ作る。テーマの変化は、下の Effect で色だけを替える
  const initialTheme = useRef(theme);
  // constraint: 端末の入力の購読は、ログの端末ごとに 1 度だけ張る。onInput が替わっても張り直さず、今の関数を読む
  const onInputRef = useRef(onInput);
  useLayoutEffect(() => {
    onInputRef.current = onInput;
  }, [onInput]);
  const [modifiers, setModifiers] = useState(noModifiers);
  const modifiersRef = useRef(noModifiers);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [text, setText] = useState<string>();
  const textRef = useRef<HTMLPreElement>(null);
  const [shownLog, setShownLog] = useState(log);
  if (shownLog !== log) {
    setShownLog(log);
    setModifiers(noModifiers);
    setPasteFailed(false);
    setText(undefined);
  }

  const changeModifiers = (next: TerminalModifiers) => {
    modifiersRef.current = next;
    setModifiers(next);
  };

  useEffect(() => {
    const parent = parentRef.current;
    if (!parent) return;
    const terminal = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontFamily: getComputedStyle(parent).fontFamily,
      fontSize: Number.parseFloat(getComputedStyle(parent).fontSize),
      theme: toXtermTheme(initialTheme.current, paneBackground(parent)),
    });
    terminalRef.current = terminal;
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(parent);
    // constraint: 書き直す出力の中の問い合わせに端末が返す応答を、入力としてシェルに送らない。書き終えてから入力を受ける
    let input: { dispose: () => void } | undefined;
    let disposed = false;
    terminal.write(log.output.read(), () => {
      if (disposed) return;
      input = terminal.onData((data) => {
        const current = modifiersRef.current;
        const combined = hasModifiers(current) ? withModifiers(data, current) : undefined;
        if (combined !== undefined) {
          modifiersRef.current = noModifiers;
          setModifiers(noModifiers);
        }
        setPasteFailed(false);
        send(log, onInputRef.current, combined ?? data);
      });
    });
    const unsubscribe = log.output.subscribe((chunk) => terminal.write(chunk));
    // Tab はシェルに送るので、切り替えのキーで、Tab がフォーカスを移す形にする。キーボードだけで端末の外へ出られるようにする
    let tabMovesFocus = false;
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      if (isTabFocusToggle(event)) {
        tabMovesFocus = !tabMovesFocus;
        event.preventDefault();
        return false;
      }
      return !(tabMovesFocus && event.key === "Tab");
    });
    let size = "";
    const resize = () => {
      // 文字の面を開いている間は、端末を隠していて大きさを測れない
      if (parent.clientWidth === 0) return;
      fit.fit();
      // 仕切りを引いている間は、列と行が変わらない通知も来る
      if (size === `${terminal.cols}x${terminal.rows}`) return;
      size = `${terminal.cols}x${terminal.rows}`;
      log.resize({ cols: terminal.cols, rows: terminal.rows });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    return () => {
      observer.disconnect();
      disposed = true;
      input?.dispose();
      unsubscribe();
      terminal.dispose();
      terminalRef.current = null;
      modifiersRef.current = noModifiers;
    };
  }, [log]);

  useEffect(() => {
    const parent = parentRef.current;
    if (terminalRef.current && parent) {
      terminalRef.current.options.theme = toXtermTheme(theme, paneBackground(parent));
    }
  }, [theme]);

  const textOpen = text !== undefined;
  const wasTextOpen = useRef(false);
  useLayoutEffect(() => {
    const element = textRef.current;
    if (textOpen && element) element.scrollTop = element.scrollHeight;
    // constraint: 端末は、文字の面を閉じて隠すのをやめた後でないと、フォーカスを受けられない
    if (!textOpen && wasTextOpen.current) terminalRef.current?.focus();
    wasTextOpen.current = textOpen;
  }, [textOpen]);

  const sendKey = (key: TerminalKey) => {
    const terminal = terminalRef.current;
    const current = modifiersRef.current;
    changeModifiers(noModifiers);
    setPasteFailed(false);
    if (terminal)
      send(log, onInput, keySequence(key, current, terminal.modes.applicationCursorKeysMode));
  };

  const paste = () => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    changeModifiers(noModifiers);
    setPasteFailed(false);
    // constraint: 貼り付ける文字は、修飾のキーと組まない。terminal.paste は onData を通るので使わず、xterm.js と同じ形を組んで送る
    void pasteFromClipboard({
      read: () => navigator.clipboard.readText(),
      isCurrent: () => terminalRef.current === terminal,
      send: (clipboard) => {
        terminal.scrollToBottom();
        send(log, onInput, pasteSequence(clipboard, terminal.modes.bracketedPasteMode));
      },
      fail: () => setPasteFailed(true),
    });
  };

  const openText = () => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    changeModifiers(noModifiers);
    setPasteFailed(false);
    setText(bufferText(terminal.buffer.active));
  };

  const closeText = () => setText(undefined);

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
          onModifiersChange={(next) => {
            changeModifiers(next);
            setPasteFailed(false);
          }}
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
