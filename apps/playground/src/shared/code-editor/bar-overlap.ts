import type { EditorView } from "@codemirror/view";

/**
 * エディタの見える範囲の下端が、ペインに重ねた下の帯に覆われる高さ（px）。
 * 下の帯が無いか、エディタが帯より上で終わるときは 0。帯の高さは PaneTabs が `--app-pane-tabs-bar-room` で渡す。
 */
export function barOverlap(view: EditorView): number {
  const pane = view.dom.closest("[data-pane]");
  if (!pane) return 0;
  const room = Number.parseFloat(
    getComputedStyle(pane).getPropertyValue("--app-pane-tabs-bar-room"),
  );
  if (!room) return 0;
  const covered =
    view.scrollDOM.getBoundingClientRect().bottom - (pane.getBoundingClientRect().bottom - room);
  return Math.max(0, covered);
}
