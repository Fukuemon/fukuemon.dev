import { acceptCompletion, insertBracket } from "@codemirror/autocomplete";
import {
  cursorCharLeft,
  cursorCharRight,
  cursorLineDown,
  cursorLineUp,
  indentMore,
  undo,
} from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import type { EditorKey } from "@fukuemon/ui";

const COMMANDS: Partial<Record<EditorKey, (view: EditorView) => boolean>> = {
  Tab: (view) => acceptCompletion(view) || indentMore(view),
  ArrowLeft: cursorCharLeft,
  ArrowRight: cursorCharRight,
  ArrowUp: cursorLineUp,
  ArrowDown: cursorLineDown,
  Undo: undo,
};

/** 文字のキーは、キーボードで打ったときと同じく、括弧と引用符を対で入れる。 */
function type(view: EditorView, text: string) {
  if (view.state.readOnly) return;
  const paired = insertBracket(view.state, text);
  if (paired) {
    view.dispatch(paired);
    return;
  }
  view.dispatch(view.state.replaceSelection(text), {
    scrollIntoView: true,
    userEvent: "input.type",
  });
}

/**
 * 補助のキーの 1 つを、エディタに適用する。日本語の変換中は何もしない。
 *
 * @param view - 書き込む先のエディタ
 * @param key - 押したキー
 */
export function applyEditorKey(view: EditorView, key: EditorKey): void {
  if (view.composing || view.compositionStarted) return;
  const command = COMMANDS[key];
  if (command) command(view);
  else type(view, key);
}
