import type { TerminalKey, TerminalModifiers } from "@fukuemon/ui";

// constraint: xterm の修飾の番号は Shift が 1、Alt が 2、Ctrl が 4 の和に 1 を足す(出典: https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
const ALT_BIT = 2;
const CTRL_BIT = 4;
// constraint: 制御の文字は、対応する英大文字と記号の文字コードから 0x40 を引いた値である(出典: https://www.rfc-editor.org/rfc/rfc20)
const CONTROL_CODE_OFFSET = 0x40;

type KeyInput = Pick<KeyboardEvent, "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;

/**
 * 端末の Tab で、フォーカスを移すかシェルに送るかを切り替えるキーかを返す。
 * CodeMirror と VS Code と同じく、Ctrl+M、Mac では Shift+Alt+M にする。
 */
export function isTabFocusToggle(event: KeyInput, mac: boolean): boolean {
  if (event.code !== "KeyM" || event.metaKey) return false;
  return mac
    ? event.shiftKey && event.altKey && !event.ctrlKey
    : event.ctrlKey && !event.shiftKey && !event.altKey;
}

const ESC = "\u001B";

/** 開いた直後と、修飾を 1 回の入力に使った後の、修飾を何も待っていない状態。 */
export const noModifiers: TerminalModifiers = { ctrl: false, alt: false, shift: false };

/** 次の入力と組む修飾（Ctrl、Alt、Shift）が 1 つでもあれば true を返す。 */
export const hasModifiers = (modifiers: TerminalModifiers) =>
  modifiers.ctrl || modifiers.alt || modifiers.shift;

const withAlt = (text: string, modifiers: TerminalModifiers) =>
  modifiers.alt ? `${ESC}${text}` : text;

/**
 * 補助のキーを押したときに端末に送る文字の列。xterm.js 6.0.0 の Keyboard.ts と同じ形にする。
 * 矢印は、修飾が無ければ端末のアプリケーションカーソルのモードで形が変わり、修飾があれば `CSI 1;<修飾> A` の形にする。
 */
export function keySequence(
  key: TerminalKey,
  modifiers: TerminalModifiers = noModifiers,
  applicationCursor = false,
): string {
  const arrow = (code: string) => {
    const value =
      (modifiers.shift ? 1 : 0) + (modifiers.alt ? ALT_BIT : 0) + (modifiers.ctrl ? CTRL_BIT : 0);
    if (value > 0) return `${ESC}[1;${value + 1}${code}`;
    return applicationCursor ? `${ESC}O${code}` : `${ESC}[${code}`;
  };
  switch (key) {
    case "Escape":
      return withAlt(ESC, modifiers);
    case "Tab":
      return modifiers.shift ? `${ESC}[Z` : "\t";
    case "Enter":
      return withAlt("\r", modifiers);
    case "Backspace":
      return withAlt(modifiers.ctrl ? "\b" : "\u007F", modifiers);
    case "ArrowUp":
      return arrow("A");
    case "ArrowDown":
      return arrow("B");
    case "ArrowRight":
      return arrow("C");
    case "ArrowLeft":
      return arrow("D");
    case "|":
    case "/":
    case "~":
    case "-":
      return withModifiers(key, modifiers) ?? key;
  }
}

/**
 * 補助のキーの修飾と組んだ 1 文字の入力を返す。Shift は英字を大文字にし、Ctrl は英字と `@[\]^_` を制御の文字にし、Alt は前に ESC を付ける。
 * 修飾と組む入力でないとき（端末の応答、複数の文字）は undefined を返し、呼ぶ側は修飾を外さない。
 */
export function withModifiers(data: string, modifiers: TerminalModifiers): string | undefined {
  if (!/^.$/su.test(data) || data === ESC) return undefined;
  let text = modifiers.shift && /^[a-z]$/u.test(data) ? data.toUpperCase() : data;
  if (modifiers.ctrl && /^[A-Za-z@[\\\]^_]$/u.test(text)) {
    text = String.fromCharCode(text.toUpperCase().charCodeAt(0) - CONTROL_CODE_OFFSET);
  }
  return withAlt(text, modifiers);
}

/**
 * 貼り付ける文字の列。xterm.js の貼り付けと同じく、改行を CR にし、端末が bracketed paste のモードのときだけ囲む。
 * 中の終わりの印は、囲みを抜けて残りをコマンドとして実行させないよう取り除く。
 * 取り除いた後の前後の断片が新しい終わりの印になる入れ子もあるので、無くなるまで繰り返す。
 */
export function pasteSequence(text: string, bracketed: boolean): string {
  const end = `${ESC}[201~`;
  let body = text;
  while (body.includes(end)) body = body.replaceAll(end, "");
  body = body.replace(/\r?\n/gu, "\r");
  return bracketed ? `${ESC}[200~${body}${ESC}[201~` : body;
}

/**
 * クリップボードを読んで貼り付ける。読むのを待つ間に端末が替わったら、成功も失敗も反映しない。
 * 前の端末で始めた操作の文字を、起動し直した後のシェルに送らないためである。
 */
export async function pasteFromClipboard(options: {
  read: () => Promise<string>;
  isCurrent: () => boolean;
  send: (text: string) => void;
  fail: () => void;
}): Promise<void> {
  let text: string;
  try {
    text = await options.read();
  } catch {
    if (options.isCurrent()) options.fail();
    return;
  }
  if (!options.isCurrent()) return;
  if (text === "") options.fail();
  else options.send(text);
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
