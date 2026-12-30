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
