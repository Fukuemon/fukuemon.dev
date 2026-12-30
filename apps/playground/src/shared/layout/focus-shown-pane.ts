/** 見えている面の全体（`data-pane` の要素）へフォーカスを移す。面が無ければ何もしない。 */
export function focusShownPane() {
  document.querySelector<HTMLElement>("[data-pane]:not([hidden])")?.focus();
}
