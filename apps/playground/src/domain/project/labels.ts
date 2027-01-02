type SaveState = {
  canSave: boolean;
  installing: boolean;
  overLimit: boolean;
  saveFailed: boolean;
  /** 別のタブがレコードを替えたために保存を止めているときは true にする。 */
  conflicted?: boolean;
  /** 保存を待っている変更があるときは true にする。 */
  pending: boolean;
  /** このページで最後に保存が通った時刻。 */
  savedAt: number | undefined;
  /** 幅が 768px 未満のときは true にする。時刻を省く。 */
  compact: boolean;
};

const MINUTE_DIGITS = 2;

const clock = (time: number) => {
  const date = new Date(time);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(MINUTE_DIGITS, "0")}`;
};

/**
 * ヘッダに出すプロジェクトの名前。記事のプロジェクトは、埋め込みの ID の 2 つ目の区切り（記事の中のプロジェクトの名前）を出す。
 * 記事から開いていないサンプルは、サンプルの表示の名前を出す。
 */
export const projectName = ({
  embedId,
  sample,
}: {
  embedId?: string | undefined;
  sample?: { name: string } | undefined;
}) => embedId?.split("/")[1] ?? sample?.name ?? "";

/** ヘッダの保存の状態のラベル。保存できない理由と保存していない理由は「?」のヘルプと通知で出す。 */
export const saveStatusLabel = ({
  canSave,
  installing,
  overLimit,
  saveFailed,
  conflicted = false,
  pending,
  savedAt,
  compact,
}: SaveState) => {
  if (!canSave) return "保存できません";
  if (installing) return "読み込み中";
  if (overLimit || conflicted) return "保存していません";
  if (saveFailed) return "保存できませんでした";
  if (pending) return "未保存";
  if (savedAt === undefined || compact) return "保存済み";
  return `保存済み ${clock(savedAt)}`;
};
