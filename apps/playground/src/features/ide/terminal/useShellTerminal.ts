import type { TerminalKey, TerminalModifiers, VsCodeTheme } from "@fukuemon/ui";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { type ShellTerminal, isTerminalReply } from "../session/launch/log-terminal.adapter";
import {
  bufferText,
  hasModifiers,
  isTabFocusToggle,
  keySequence,
  noModifiers,
  pasteFromClipboard,
  pasteSequence,
  withModifiers,
} from "./terminal-keys.logic";
import { toXtermTheme } from "./terminal-theme.logic";

/** 端末の表示、スクロールバック、モードを初期に戻す制御の文字（RIS）。 */
const RESET_TERMINAL = "\u001Bc";

const isMac = /Mac/.test(globalThis.navigator?.platform ?? "");

/** ペインの面の色。xterm.js は CSS の変数を読まないので、計算した値を色の値で渡す。テーマの切り替えでは、CSS の側が先に替わっている。 */
const paneBackground = (element: Element) =>
  getComputedStyle(element).getPropertyValue("--app-color-surface-pane").trim() || undefined;

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const HEX_RADIX = 16;

/** 起動前の案内の行。デザインシステムの控えめな文字の色で描き、色を読めないときは本文の色にする。 */
const hintLine = (text: string, element: Element) => {
  const color = getComputedStyle(element).getPropertyValue("--app-color-text-secondary").trim();
  const channels = HEX_COLOR.exec(color)
    ?.slice(1)
    .map((channel) => Number.parseInt(channel, HEX_RADIX));
  const start = channels ? `\u001B[38;2;${channels.join(";")}m` : "";
  return `${start}${text}\u001B[0m\r\n`;
};

/** 入力をシェルの端末に送る。端末に送る全ての入力は、ここを通して onInput にも渡す。onInput が false を返した入力は送らない。onInput が失敗しても入力は送る。 */
const send = (
  shell: ShellTerminal,
  onInput: ((data: string) => boolean | void) | undefined,
  data: string,
) => {
  let dropped = false;
  try {
    dropped = onInput?.(data) === false;
  } finally {
    if (!dropped) shell.write(data);
  }
};

/**
 * シェルの端末を xterm.js の端末につなぐ。parentRef の要素に端末を作り、今までの出力を書いてから、追加の出力を書き、入力と端末の大きさをシェルの端末に渡す。
 * テーマが替わったら端末の色を替え、補助のキーの行、貼り付け、文字の面への切り替えの状態と操作を返す。
 * シェルの端末が替わったら（実行環境を起動し直したら）、文字の面、貼り付けの失敗の知らせ、修飾のキーを初期に戻す。
 */
export function useShellTerminal({
  shell,
  theme,
  onInput,
  idleHint,
}: {
  shell: ShellTerminal;
  theme: VsCodeTheme;
  onInput: ((data: string) => boolean | void) | undefined;
  idleHint?: string | undefined;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal>(null);
  // constraint: 端末は、シェルの端末ごとに 1 度だけ作る。テーマの変化は、下の Effect で色だけを替える
  const initialTheme = useRef(theme);
  // constraint: 端末の入力の購読は、シェルの端末ごとに 1 度だけ張る。onInput が替わっても張り直さず、今の関数を読む
  const onInputRef = useRef(onInput);
  const idleHintRef = useRef(idleHint);
  /** 今の端末に案内を書いたか。 */
  const hintShownRef = useRef(false);
  /** 出力を書き直している間は true である。 */
  const replayingRef = useRef(false);
  useLayoutEffect(() => {
    onInputRef.current = onInput;
    idleHintRef.current = idleHint;
  }, [onInput, idleHint]);
  const [modifiers, setModifiers] = useState(noModifiers);
  const modifiersRef = useRef(noModifiers);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [text, setText] = useState<string>();
  const textRef = useRef<HTMLPreElement>(null);
  const [shownShell, setShownShell] = useState(shell);
  if (shownShell !== shell) {
    setShownShell(shell);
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
    const existing = shell.output.read();
    const hint = existing === "" ? idleHintRef.current : undefined;
    hintShownRef.current = hint !== undefined;
    const initial = hint === undefined ? existing : hintLine(hint, parent);
    terminal.write(initial, () => {
      if (disposed) return;
      input = terminal.onData((data) => {
        if (replayingRef.current && isTerminalReply(data)) return;
        const current = modifiersRef.current;
        const combined = hasModifiers(current) ? withModifiers(data, current) : undefined;
        if (combined !== undefined) {
          modifiersRef.current = noModifiers;
          setModifiers(noModifiers);
        }
        setPasteFailed(false);
        send(shell, onInputRef.current, combined ?? data);
      });
    });
    const unsubscribe = shell.output.subscribe((chunk) => terminal.write(chunk));
    // Tab はシェルに送るので、切り替えのキーで、Tab がフォーカスを移す形にする。キーボードだけで端末の外へ出られるようにする
    let tabMovesFocus = false;
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      if (isTabFocusToggle(event, isMac)) {
        tabMovesFocus = !tabMovesFocus;
        event.preventDefault();
        return false;
      }
      return !(tabMovesFocus && event.key === "Tab");
    });
    // constraint: 案内はフォーカスのたびに同じ操作を示すので、外へ出たら指定を戻す。ウィンドウの切り替えは、activeElement が端末の中に残るので戻さない
    const resetTabFocus = ({ relatedTarget }: FocusEvent) => {
      const inside = (node: EventTarget | null) => node instanceof Node && parent.contains(node);
      if (!inside(relatedTarget) && !inside(document.activeElement)) tabMovesFocus = false;
    };
    parent.addEventListener("focusout", resetTabFocus);
    let size = "";
    const resize = () => {
      // 文字の面を開いている間は、端末を隠していて大きさを測れない
      if (parent.clientWidth === 0) return;
      fit.fit();
      // 仕切りを引いている間は、列と行が変わらない通知も来る
      if (size === `${terminal.cols}x${terminal.rows}`) return;
      size = `${terminal.cols}x${terminal.rows}`;
      shell.resize({ cols: terminal.cols, rows: terminal.rows });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    // constraint: 文字の大きさは、開いた後に字体が読み込まれて変わる。面の大きさは変わらないので、端末の中身も見る
    const screen = parent.querySelector(".xterm-screen");
    if (screen) observer.observe(screen);
    return () => {
      observer.disconnect();
      parent.removeEventListener("focusout", resetTabFocus);
      disposed = true;
      input?.dispose();
      unsubscribe();
      terminal.dispose();
      terminalRef.current = null;
      modifiersRef.current = noModifiers;
      replayingRef.current = false;
    };
  }, [shell]);

  // constraint: 案内は出力に入れないので、端末を初期に戻して出力を書き直すと案内だけが消える。どちらも write に通し、先に届いた出力より後に処理させる
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal || idleHint !== undefined || !hintShownRef.current) return;
    hintShownRef.current = false;
    // constraint: 書き直す出力の中の問い合わせには一度応答しているので、書き直す間の応答はシェルに送らない
    terminal.write("", () => {
      replayingRef.current = true;
    });
    terminal.write(RESET_TERMINAL + shell.output.read(), () => {
      replayingRef.current = false;
    });
  }, [idleHint, shell]);

  const drawnThemeRef = useRef(theme);
  useEffect(() => {
    const parent = parentRef.current;
    const terminal = terminalRef.current;
    if (!terminal || !parent) return;
    terminal.options.theme = toXtermTheme(theme, paneBackground(parent));
    // constraint: 案内の色は書いた時の値で残るので、テーマが替わったら書き直す
    const hint = idleHintRef.current;
    if (drawnThemeRef.current !== theme && hintShownRef.current && hint !== undefined) {
      terminal.write(RESET_TERMINAL + hintLine(hint, parent));
    }
    drawnThemeRef.current = theme;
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
      send(shell, onInput, keySequence(key, current, terminal.modes.applicationCursorKeysMode));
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
        send(shell, onInput, pasteSequence(clipboard, terminal.modes.bracketedPasteMode));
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

  return {
    isMac,
    parentRef,
    textRef,
    /** 文字の面に出す、端末の出力の文字。文字の面を閉じているときは undefined である。 */
    text,
    modifiers,
    pasteFailed,
    sendKey,
    paste,
    openText,
    closeText: () => setText(undefined),
    changeModifiers: (next: TerminalModifiers) => {
      changeModifiers(next);
      setPasteFailed(false);
    },
  };
}
