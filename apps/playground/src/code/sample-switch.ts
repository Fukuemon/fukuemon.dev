/**
 * サンプルを切り替える前に、保存していない変更が消えることを確かめるか。
 * 上限を超えたとき、保存に失敗したとき、訪問者の変更を保存できていないときに確かめる。
 */
export const needsSwitchConfirm = ({
  overLimit,
  saveFailed,
  savePending,
}: {
  overLimit: boolean;
  saveFailed: boolean;
  savePending: boolean;
}): boolean => overLimit || saveFailed || savePending;
