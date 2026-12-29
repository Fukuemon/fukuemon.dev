import { EditorView, ViewPlugin } from "@codemirror/view";

/**
 * エディタの高さが変わったとき、入力欄にフォーカスがあれば、カーソルの行まで送る。
 * 画面のキーボードが出て枠が低くなった直後は、次に入力するまで CodeMirror が送らないためである。
 */
export const keepCursorVisible = ViewPlugin.define((view) => {
  // constraint: jsdom は ResizeObserver を持たない
  if (typeof ResizeObserver === "undefined") return {};
  let height: number | undefined;
  const observer = new ResizeObserver(([entry]) => {
    const next = entry?.contentRect.height;
    const changed = height !== undefined && next !== height;
    height = next;
    // constraint: 高さ 0 は隠したペインで、送る先が無い
    if (!changed || !next || !view.hasFocus) return;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head) });
  });
  observer.observe(view.dom);
  return { destroy: () => observer.disconnect() };
});
