/** 配置の計算の端数で、見えている要素を隠れていると扱わないための余り（px）。 */
const SUBPIXEL = 0.5;

/**
 * 横に送る並びの中で、item の全体が見えていなければ、並びの横の位置だけを変えて見える位置にする。ページと、並びの外の要素は送らない。
 *
 * @param strip - 横に送る並び
 * @param item - 見える位置にする、並びの中の要素
 */
export function revealInStrip(strip: HTMLElement, item: Element): void {
  const view = strip.getBoundingClientRect();
  const box = item.getBoundingClientRect();
  const left = view.left + strip.clientLeft;
  const right = left + strip.clientWidth;
  if (box.left >= left - SUBPIXEL && box.right <= right + SUBPIXEL) return;
  const style = getComputedStyle(strip);
  const start = left + (Number.parseFloat(style.paddingLeft) || 0);
  const end = right - (Number.parseFloat(style.paddingRight) || 0);
  // constraint: 並びより広い要素は、左の端を合わせる
  if (box.left < start) strip.scrollLeft += box.left - start;
  else strip.scrollLeft += Math.min(box.right - end, box.left - start);
}
