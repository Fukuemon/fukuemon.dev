type SaveState = {
  canSave: boolean;
  installing: boolean;
  overLimit: boolean;
  saveFailed: boolean;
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

/**
 * ヘッダの保存の状態のラベル。保存できない理由と保存していない理由は「?」のヘルプで出す。
 * 何も変えていない間は、記事の初期のファイルのままなので「保存しました」にする。
 */
export const saveStatusLabel = ({ canSave, installing, overLimit, saveFailed }: SaveState) => {
  if (!canSave) return "保存できません";
  if (installing) return "読み込み中";
  if (overLimit) return "保存していません";
  if (saveFailed) return "保存できません";
  return "保存しました";
};
