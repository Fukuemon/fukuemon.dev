/**
 * ダブルクリックの 2 回目以降の click かを返す。確認の文が足された直後に、読む前の 2 回目の押下で確定するのを防ぐために使う。
 * キーボードでの確定（detail が 0）と、間を空けて押した click（detail が 1）では false である。
 * event は省ける。`ConfirmDialog` の onConfirm の型に引数は無く、渡される click の event を型で保証できないためである。
 */
export const isRepeatClick = (event?: { detail: number }): boolean =>
  event !== undefined && event.detail > 1;
