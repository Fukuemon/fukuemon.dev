/**
 * 見えている面の全体（`data-pane` の要素）へフォーカスを移す。面が無ければ何もしない。
 * 面を押しただけではフォーカスが移らないように、`tabindex` の無い面には、移すときに付ける。
 * 付けた `tabindex` は、フォーカスが外れたら `PaneTabs` が消す。
 */
export function focusShownPane() {
  const pane = document.querySelector<HTMLElement>("[data-pane]:not([hidden])");
  if (!pane) return;
  if (!pane.hasAttribute("tabindex")) pane.tabIndex = -1;
  pane.focus();
}
