import { type EditorView, ViewPlugin } from "@codemirror/view";
import { barOverlap } from "./bar-overlap";

/** カーソルの行と、エディタの上下の端の間に残す余白 */
const MARGIN = 5;

/** 行の高さがこの段数を超えたら、折り返した行とみなす */
const WRAPPED_ROWS = 1.5;
const HALF = 0.5;

/** 主のカーソルの行を、エディタの見える範囲の上端からの位置で測り、縦だけを送る。 */
export function scrollCursorLine(view: EditorView): void {
  view.requestMeasure({
    read: () => {
      const { state, scrollDOM, documentTop } = view;
      const { head } = state.selection.main;
      const block = view.lineBlockAt(head);
      let top = documentTop + block.top;
      let { height } = block;
      // constraint: 折り返した行は見える高さより高くなりうるので、行の全体でなくカーソルのある段に合わせる
      const cursor = height > view.defaultLineHeight * WRAPPED_ROWS ? view.coordsAtPos(head) : null;
      if (cursor) {
        height = view.defaultLineHeight;
        // constraint: cursor の矩形は字の高さで、行の高さより低いので、中心をそろえる
        top = cursor.top - (height - (cursor.bottom - cursor.top)) * HALF;
      }
      top -= scrollDOM.getBoundingClientRect().top;
      return { top, bottom: top + height, height: scrollDOM.clientHeight - barOverlap(view) };
    },
    write: ({ top, bottom, height }) => {
      if (top < MARGIN) view.scrollDOM.scrollTop += top - MARGIN;
      else if (bottom > height - MARGIN) view.scrollDOM.scrollTop += bottom - height + MARGIN;
    },
  });
}

/**
 * エディタの高さが変わったとき、入力欄にフォーカスがあれば、カーソルの行まで縦だけを送る。
 * 画面のキーボードが出て枠が低くなった直後は、次に入力するまで CodeMirror が送らないためである。
 */
export const keepCursorVisible = ViewPlugin.define((view) => {
  // constraint: jsdom は ResizeObserver を持たない
  if (typeof ResizeObserver === "undefined") return {};
  let height: number | undefined;
  const observer = new ResizeObserver(([entry]) => {
    const next = entry?.contentRect.height;
    const previous = height;
    // constraint: 低い横向きで入力中に回すと、フォーカスがあるまま高さが一時的に 0 になる。直前の高さを残し、戻ったときにカーソルの行まで送る
    if (next === 0 && view.hasFocus) return;
    height = next;
    // constraint: ここに残る高さ 0 は、フォーカスの無い隠したペインで、送る先が無い。その 0 から戻したときは、読んでいた位置を変えない
    if (!previous || !next || next === previous || !view.hasFocus) return;
    scrollCursorLine(view);
  });
  observer.observe(view.dom);
  return { destroy: () => observer.disconnect() };
});
