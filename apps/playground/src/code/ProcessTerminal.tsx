import "@xterm/xterm/css/xterm.css";

import type { ProcessHandle } from "@fukuemon/node-runtime";
import type { VsCodeTheme } from "@fukuemon/ui";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useRef } from "react";

import { isTabFocusToggle } from "./terminal-keys";
import { toXtermTheme } from "./terminal-theme";

/** ペインの面の色。xterm.js は CSS の変数を読まないので、計算した値を色の値で渡す。テーマの切り替えでは、CSS の側が先に替わっている。 */
const paneBackground = (element: Element) =>
  getComputedStyle(element).getPropertyValue("--fd-color-surface-pane").trim() || undefined;

/** 1 つのプロセスの端末。今までの出力を書いてから、追加の出力を書き、入力と端末の大きさをプロセスに渡す。 */
export function ProcessTerminal({ handle, theme }: { handle: ProcessHandle; theme: VsCodeTheme }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal>(null);
  // 端末は、プロセスごとに 1 度だけ作る。テーマの変化は、下の Effect で色だけを替える
  const initialTheme = useRef(theme);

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
    terminal.write(handle.output.read());
    const unsubscribe = handle.output.subscribe((chunk) => terminal.write(chunk));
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
    const input = terminal.onData((data) => handle.write(data));
    let size = "";
    const resize = () => {
      fit.fit();
      // 仕切りを引いている間は、列と行が変わらない通知も来る
      if (size === `${terminal.cols}x${terminal.rows}`) return;
      size = `${terminal.cols}x${terminal.rows}`;
      handle.resize({ cols: terminal.cols, rows: terminal.rows });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    return () => {
      observer.disconnect();
      input.dispose();
      unsubscribe();
      terminal.dispose();
      terminalRef.current = null;
    };
  }, [handle]);

  useEffect(() => {
    const parent = parentRef.current;
    if (terminalRef.current && parent) {
      terminalRef.current.options.theme = toXtermTheme(theme, paneBackground(parent));
    }
  }, [theme]);

  return <div className="min-h-0 flex-1 overflow-hidden p-2" ref={parentRef} />;
}
