import { NOTICE_KIND_ORDER, type NoticeKind } from "../../base/Toast/NoticeIcon";

export type { NoticeKind } from "../../base/Toast/NoticeIcon";

/** 「お知らせ」の面の 1 件に置ける復帰の操作。 */
export type NoticeAction = {
  /** 操作ボタンのラベル。 */
  label: string;
  /** ボタンを押したときに呼ぶ。 */
  onAction: () => void;
};

/** 続いている状態（「今の状態」）の 1 件。完了は含めない。 */
export type NoticeItem = {
  /** 状態を識別する一意な ID。 */
  id: string;
  /** 通知の種類（失敗・注意・お知らせ）。 */
  kind: NoticeKind;
  /** 1 件だけのときに件数のボタンへ出す短い名前。 */
  label: string;
  /** 通知のタイトル。 */
  title: string;
  /** 通知の本文。 */
  message?: string | undefined;
  /** 復帰の操作。1 件につき 1 つまで。今の状態だけに表示する。 */
  action?: NoticeAction | undefined;
};

/** 閉じた通知（「これまでの通知」）の 1 件。 */
export type NoticeHistoryItem = {
  /** 履歴の項目を識別する ID。 */
  id: string;
  /** 通知の種類（失敗・注意・お知らせ）。完了と「取り消す」付きは含めない。 */
  kind: NoticeKind;
  /** 通知のタイトル。 */
  title: string;
  /** 通知の本文。 */
  message?: string | undefined;
  /** 閉じた時刻の表示用文字列（例: "14:23"）。 */
  timestamp?: string | undefined;
};

/** 種類ごとの件数。並びは失敗、注意、お知らせの順。 */
export type NoticeKindCount = Readonly<{
  kind: NoticeKind;
  count: number;
}>;

/**
 * 通知の一覧を、失敗・注意・お知らせの順に並べる。同じ種類の中では元の順を保つ。
 *
 * @param items - 並び替える通知の配列
 * @returns 種類順に並んだ新しい配列
 */
export function sortNoticesByKind<T extends { readonly kind: NoticeKind }>(
  items: readonly T[],
): readonly T[] {
  return [...items].sort(
    (left, right) => NOTICE_KIND_ORDER.indexOf(left.kind) - NOTICE_KIND_ORDER.indexOf(right.kind),
  );
}

/**
 * 通知の種類ごとの件数を、失敗・注意・お知らせの順で集計する。0 件の種類は省く。
 *
 * @param items - 集計する通知の配列
 * @returns 件数が 1 以上の種類の配列
 */
export function countNoticesByKind(
  items: readonly { readonly kind: NoticeKind }[],
): readonly NoticeKindCount[] {
  const result: NoticeKindCount[] = [];
  for (const kind of NOTICE_KIND_ORDER) {
    const count = items.filter((item) => item.kind === kind).length;
    if (count > 0) result.push({ kind, count });
  }
  return result;
}

/**
 * 履歴の先頭に項目を追加し、同じ ID の古い項目を除いて上限件数までに収める。
 *
 * @param current - 現在の履歴の配列
 * @param entry - 先頭に追加する履歴項目
 * @param maxLength - 保持する最大件数
 * @returns 更新後の履歴の配列
 */
export function prependNoticeHistory(
  current: readonly NoticeHistoryItem[],
  entry: NoticeHistoryItem,
  maxLength: number,
): readonly NoticeHistoryItem[] {
  return [entry, ...current.filter((item) => item.id !== entry.id)].slice(0, maxLength);
}
