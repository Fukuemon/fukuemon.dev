import type { TerminalKey } from "@fukuemon/ui";

type KeyInput = Pick<KeyboardEvent, "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;

const isMac = /Mac/.test(globalThis.navigator?.platform ?? "");

/**
 * 端末の Tab で、フォーカスを移すかシェルに送るかを切り替えるキーかを返す。
 * CodeMirror と VS Code と同じく、Ctrl+M、Mac では Shift+Alt+M にする。
 */
export function isTabFocusToggle(event: KeyInput, mac = isMac): boolean {
  if (event.code !== "KeyM" || event.metaKey) return false;
  return mac
    ? event.shiftKey && event.altKey && !event.ctrlKey
    : event.ctrlKey && !event.shiftKey && !event.altKey;
}

const ESC = "\u001B";

/** 補助のキーを押したときに端末に送る文字の列。矢印は、端末のアプリケーションカーソルのモードで形が変わる。 */
export function keySequence(key: TerminalKey, applicationCursor = false): string {
  const arrow = (code: string) => (applicationCursor ? `${ESC}O${code}` : `${ESC}[${code}`);
  switch (key) {
    case "Escape":
      return ESC;
    case "Tab":
      return "\t";
    case "ArrowUp":
      return arrow("A");
    case "ArrowDown":
      return arrow("B");
    case "ArrowRight":
      return arrow("C");
    case "ArrowLeft":
      return arrow("D");
    default:
      return key;
  }
}

/**
 * 補助のキーの Ctrl と組んだ入力を返す。英字と `@[\]^_` は制御の文字にし、ほかの 1 文字はそのまま返す。
 * Ctrl と組む入力でないとき（端末の応答、複数の文字）は undefined を返し、呼ぶ側は Ctrl を外さない。
 */
export function withCtrl(data: string): string | undefined {
  if ([...data].length !== 1 || data === ESC) return undefined;
  if (!/^[A-Za-z@[\\\]^_]$/u.test(data)) return data;
  return String.fromCharCode(data.toUpperCase().charCodeAt(0) - 0x40);
}

type BufferLine = { isWrapped: boolean; translateToString: (trimRight?: boolean) => string };
type Buffer = { length: number; getLine: (index: number) => BufferLine | undefined };

/** 端末の画面とスクロールバックの文字。折り返した行はつなぎ、末尾の空の行は除く。 */
export function bufferText(buffer: Buffer): string {
  const lines: string[] = [];
  for (let index = 0; index < buffer.length; index += 1) {
    const line = buffer.getLine(index);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  while (lines.length > 0 && lines.at(-1) === "") lines.pop();
  return lines.join("\n");
}
