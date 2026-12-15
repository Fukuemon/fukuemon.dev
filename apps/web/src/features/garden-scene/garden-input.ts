// 場面のバンドルが受けるキー、ポインタ、遷移の値から、庭の操作を決める。DOM に触れない。

/** キーの押下のうち、操作を決めるのに読む値 */
export interface KeyPress {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

/** 矢印キーで和紙を移る向き。右は次、左は前の和紙へ移る。修飾キーを押しているときと、ほかのキーは 0 */
export function stationStep(e: KeyPress): -1 | 0 | 1 {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return 0;
  if (e.key === "ArrowRight") return 1;
  if (e.key === "ArrowLeft") return -1;
  return 0;
}

/** ポインタの位置を、画面の中央を 0、端を -1 と 1 にした値にする */
export function pointerOffset(
  clientX: number,
  clientY: number,
  width: number,
  height: number,
): readonly [number, number] {
  return [(clientX / width) * 2 - 1, (clientY / height) * 2 - 1];
}

/** イントロを動かさずに最後の状態にするキー。Esc と Tab */
export function skipsIntro(key: string): boolean {
  return key === "Escape" || key === "Tab";
}

/** 墨の線と署名を描く遷移の、CSS のプロパティ */
export function drawsInk(transitionProperty: string): boolean {
  return transitionProperty === "stroke-dashoffset" || transitionProperty === "--sign-w";
}

/**
 * 墨の絵を挿入した時刻から、色を差すまでに最低限待つ時間（ms）。
 * @param inkReadyAt 墨の絵を挿入した時刻
 * @param inkEnd 墨の絵を挿入してから、描き終えるまでの時間
 * @param now 今の時刻
 */
export function inkWaitMs(inkReadyAt: number, inkEnd: number, now: number): number {
  return Math.max(0, inkReadyAt + inkEnd - now);
}
