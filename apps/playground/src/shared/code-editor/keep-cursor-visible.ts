import { type EditorView, ViewPlugin } from "@codemirror/view";
import { barOverlap } from "./bar-overlap";

/** カーソルの行と、エディタの上下の端の間に残す余白 */
const MARGIN = 5;

/** 行の高さがこの段数を超えたら、折り返した行とみなす */
const WRAPPED_ROWS = 1.5;
const HALF = 0.5;

/** 折り返すエディタで、送った後に測り直す回数の上限 */
const RETRIES = 2;

/** 訪問者が自分でスクロールする操作 */
const SCROLL_INPUTS = ["wheel", "pointerdown", "touchstart", "touchmove"] as const;

/** view ごとの、予約している測り直しの取り消し */
const cancels = new WeakMap<EditorView, () => void>();

/** 主のカーソルの行を、エディタの見える範囲の上端からの位置で測り、縦だけを送る。 */
export function scrollCursorLine(view: EditorView): void {
  cancels.get(view)?.();
  scrollToCursor(view, RETRIES);
}

// constraint: 描画していない行の高さは文字数からの見積もりで、送ると測り直されてカーソルがずれる。次のフレームで測り直す
function retryNextFrame(view: EditorView, retries: number): void {
  const stop = new AbortController();
  for (const type of SCROLL_INPUTS) {
    view.dom.addEventListener(type, () => cancel(), { signal: stop.signal, passive: true });
  }
  const frame = requestAnimationFrame(() => {
    stop.abort();
    if (view.dom.isConnected) scrollToCursor(view, retries);
  });
  const cancel = () => {
    cancelAnimationFrame(frame);
    stop.abort();
  };
  cancels.set(view, cancel);
}

function scrollToCursor(view: EditorView, retries: number): void {
  view.requestMeasure({
    // constraint: key が無いと、同じ測定に並んだ要求がそれぞれ同じ量を送り、2 重に送る
    key: cancels,
    read: () => {
      const { state, scrollDOM, documentTop } = view;
      const { head, assoc } = state.selection.main;
      const block = view.lineBlockAt(head);
      let top = documentTop + block.top;
      let { height } = block;
      // constraint: assoc を渡さないと、段の末尾で折り返し位置にあるカーソルを、次の段で測る
      const found = view.lineWrapping ? view.coordsAtPos(head, assoc < 0 ? -1 : 1) : null;
      // constraint: 折り返した行は見える高さより高くなりうるので、行の全体でなくカーソルのある段に合わせる
      const cursor = height > view.defaultLineHeight * WRAPPED_ROWS ? found : null;
      if (cursor) {
        height = view.defaultLineHeight;
        // constraint: cursor の矩形は字の高さで、行の高さより低いので、中心をそろえる
        top = cursor.top - (height - (cursor.bottom - cursor.top)) * HALF;
      }
      top -= scrollDOM.getBoundingClientRect().top;
      return { top, bottom: top + height, height: scrollDOM.clientHeight - barOverlap(view) };
    },
    write: ({ top, bottom, height }) => {
      let delta = 0;
      if (top < MARGIN) delta = top - MARGIN;
      else if (bottom > height - MARGIN) delta = bottom - height + MARGIN;
      if (delta === 0) return;
      view.scrollDOM.scrollTop += delta;
      // constraint: 折り返すかは最初の測定まで false なので、呼んだ時点でなく測定の後に見る
      if (view.lineWrapping && retries > 0) retryNextFrame(view, retries - 1);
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
