import "@xterm/xterm/css/xterm.css";

import { Button, type TerminalKey, TerminalKeyBar, type VsCodeTheme } from "@fukuemon/ui";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { LogTerminal } from "./log-terminal";
import { pasteFailedMessage, terminalTextHint } from "./messages";
import { bufferText, isTabFocusToggle, keySequence, withCtrl } from "./terminal-keys";
import { toXtermTheme } from "./terminal-theme";

/** ペインの面の色。xterm.js は CSS の変数を読まないので、計算した値を色の値で渡す。テーマの切り替えでは、CSS の側が先に替わっている。 */
const paneBackground = (element: Element) =>
  getComputedStyle(element).getPropertyValue("--fd-color-surface-pane").trim() || undefined;

const canReadClipboard = () => typeof globalThis.navigator?.clipboard?.readText === "function";

/**
 * ログの端末の描画。今までの出力を書いてから、追加の出力を書き、入力と端末の大きさをログの端末に渡す。
 * 触る端末では、下に補助のキーの行を出し、「選択」で出力を長押しで選べる文字の面に切り替える。
 */
export function LogTerminalView({ log, theme }: { log: LogTerminal; theme: VsCodeTheme }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal>(null);
  // constraint: 端末は、ログの端末ごとに 1 度だけ作る。テーマの変化は、下の Effect で色だけを替える
  const initialTheme = useRef(theme);
  const [ctrl, setCtrl] = useState(false);
  const ctrlRef = useRef(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [text, setText] = useState<string>();
  const textRef = useRef<HTMLPreElement>(null);

  const changeCtrl = (next: boolean) => {
    ctrlRef.current = next;
    setCtrl(next);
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
        const combined = ctrlRef.current ? withCtrl(data) : undefined;
        if (combined !== undefined) {
          ctrlRef.current = false;
          setCtrl(false);
        }
        setPasteFailed(false);
        log.write(combined ?? data);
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
    changeCtrl(false);
    setPasteFailed(false);
    if (terminal) log.write(keySequence(key, terminal.modes.applicationCursorKeysMode));
  };

  const paste = () => {
    changeCtrl(false);
    setPasteFailed(false);
    navigator.clipboard.readText().then(
      (clipboard) => {
        if (clipboard === "") setPasteFailed(true);
        else terminalRef.current?.paste(clipboard);
      },
      () => setPasteFailed(true),
    );
  };

  const openText = () => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    changeCtrl(false);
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
          ctrl={ctrl}
          message={pasteFailed ? pasteFailedMessage : undefined}
          onCtrlChange={(next) => {
            changeCtrl(next);
            setPasteFailed(false);
          }}
          onKey={sendKey}
          onPaste={canReadClipboard() ? paste : undefined}
          onSelect={openText}
          testIds={{
            bar: "playground-code-terminal-keys",
            select: "playground-code-terminal-key-select",
            paste: "playground-code-terminal-key-paste",
            ctrl: "playground-code-terminal-key-ctrl",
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
            tabIndex={0}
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
