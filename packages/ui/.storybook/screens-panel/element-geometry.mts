/**
 * 要素が、スクロールする祖先の中でどこまで見えているかを決める。
 * 撮影（capture-story-snapshots.mts）と仕様パネルのプレビュー（preview.ts）が使い、繰り返す要素のどれを先頭とするかを揃える。
 * プレビューの束にも入るので、node のモジュールと Playwright を import しない。
 */

/** 画面の座標の矩形 */
export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

/** スクロールする祖先の見えている範囲。null の辺は、その向きに切らない */
export type ClipEdges = Readonly<{ left: number | null; right: number | null; top: number | null; bottom: number | null }>;

/**
 * 要素の枠を、スクロールする祖先の見えている範囲との交わりに切り詰める。
 *
 * @param box - 要素の枠
 * @param clips - 祖先ごとの見えている範囲
 * @returns 切り詰めた枠。交わりが空なら null
 * @example
 * clipBox({ x: 284, y: 0, width: 154, height: 20 }, [{ left: 40, right: 346, top: null, bottom: null }]);
 * // => { x: 284, y: 0, width: 62, height: 20 }
 */
export function clipBox(box: Box, clips: readonly ClipEdges[]): Box | null {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.width;
  let bottom = box.y + box.height;
  for (const clip of clips) {
    if (clip.left !== null) left = Math.max(left, clip.left);
    if (clip.right !== null) right = Math.min(right, clip.right);
    if (clip.top !== null) top = Math.max(top, clip.top);
    if (clip.bottom !== null) bottom = Math.min(bottom, clip.bottom);
  }
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** ブラウザで読んだ要素の形。`shown` は表示されているか、`clips` はスクロールする祖先の見えている範囲 */
export type ElementGeometry = Readonly<{ name: string; repeat: boolean; shown: boolean; box: Box; clips: ClipEdges[] }>;

/**
 * 要素の枠と、枠を切る祖先の見えている範囲を読む。
 * constraint: Playwright の Locator の evaluate にも渡すので、外の変数と関数を使わない(出典: https://playwright.dev/docs/evaluating)
 * constraint: html と body の overflow は画面のスクロールに移り、position: fixed の要素は画面を基準に置かれるので、どちらも要素を切る祖先に数えない(出典: https://drafts.csswg.org/css-overflow-3/#overflow-propagation と https://drafts.csswg.org/css-position-3/#fixed-position)
 *
 * @param el - 測る要素
 * @returns 名前、繰り返しの印、枠、祖先ごとの見えている範囲
 * @example
 * const { box, clips } = readGeometry(cell);
 * clipBox(box, clips); // 祖先のスクロールで全て隠れていれば null
 */
export function readGeometry(el: Element): ElementGeometry {
  const rect = el.getBoundingClientRect();
  const clips: ClipEdges[] = [];
  let current: Element | null = el;
  while (current !== null && getComputedStyle(current).position !== "fixed") {
    const parent: Element | null = current.parentElement;
    if (parent === null || parent === document.body || parent === document.documentElement) break;
    const style = getComputedStyle(parent);
    const clipX = style.overflowX !== "visible";
    const clipY = style.overflowY !== "visible";
    if (clipX || clipY) {
      const outer = parent.getBoundingClientRect();
      const left = outer.left + parent.clientLeft;
      const top = outer.top + parent.clientTop;
      clips.push({
        left: clipX ? left : null,
        right: clipX ? left + parent.clientWidth : null,
        top: clipY ? top : null,
        bottom: clipY ? top + parent.clientHeight : null,
      });
    }
    current = parent;
  }
  return {
    name: el.getAttribute("data-element") ?? "",
    repeat: el.hasAttribute("data-repeat"),
    shown: el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden",
    box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    clips,
  };
}
