/** 枠の中で受けるキーの操作。save は保存、run は実行、help はキーの一覧である。 */
export type Shortcut = "save" | "run" | "help";

// constraint: 変換を確定するキーは、isComposing が false で keyCode が 229 になるブラウザがある（出典: https://developer.mozilla.org/en-US/docs/Web/API/Element/keydown_event）
const IME_KEY_CODE = 229;

type KeyInput = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "isComposing" | "repeat" | "keyCode"
>;

/** 押したキーが割り当てたキーなら、その操作を返す。変換中と押し続けは見分けない。 */
export function shortcutKey(event: KeyInput): Shortcut | undefined {
  if (event.altKey) return undefined;
  if (event.ctrlKey || event.metaKey) {
    if (event.shiftKey) return undefined;
    if (event.key.toLowerCase() === "s") return "save";
    return event.key === "Enter" ? "run" : undefined;
  }
  return event.key === "?" ? "help" : undefined;
}

/** 変換中と押し続けのキーは受け付けない。 */
export const isAcceptedKey = (event: KeyInput) =>
  !event.isComposing && !event.repeat && event.keyCode !== IME_KEY_CODE;

/** キーを受けた要素。terminal はログとシェルの端末、field は文字を入力する欄、dialog は開いたダイアログの中である。 */
export type ShortcutPlace = { terminal: boolean; field: boolean; dialog: boolean };

/**
 * 枠で受けたキーの扱い。undefined は何もしない。blocked はブラウザの操作だけを止め、ほかは操作を実行する。
 * 端末では Command と組んだ保存だけを受け、Ctrl+S はシェルに渡す。
 */
export function frameShortcut(
  event: KeyInput,
  place: ShortcutPlace,
): Shortcut | "blocked" | undefined {
  const shortcut = shortcutKey(event);
  if (shortcut === undefined) return undefined;
  if (place.terminal && !(shortcut === "save" && event.metaKey)) return undefined;
  if (shortcut === "help" && (place.field || place.dialog)) return undefined;
  if (shortcut === "run" && place.dialog) return undefined;
  return isAcceptedKey(event) ? shortcut : "blocked";
}
