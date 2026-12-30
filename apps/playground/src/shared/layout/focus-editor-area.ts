/** 広い配置のエディタの領域を囲む要素の `data-testid`。 */
export const EDITOR_AREA_TEST_ID = "playground-code-editor-area";

/**
 * 広い配置のエディタの領域の全体（囲む要素の中の `<section>`）へフォーカスを移す。領域が無ければ何もしない。
 * `tabindex="-1"` と内側の輪の `data-focus-ring` は移すときに付けて、フォーカスが外れたら消す。輪はキーボードで移ったときだけ出る。
 */
export function focusEditorArea() {
  const area = document.querySelector<HTMLElement>(
    `[data-testid="${EDITOR_AREA_TEST_ID}"] section`,
  );
  if (!area) return;
  area.tabIndex = -1;
  area.dataset["focusRing"] = "inset";
  area.focus();
  area.addEventListener(
    "blur",
    () => {
      area.removeAttribute("tabindex");
      area.removeAttribute("data-focus-ring");
    },
    { once: true },
  );
}
