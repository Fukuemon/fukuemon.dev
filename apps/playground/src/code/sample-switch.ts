/**
 * サンプルを切り替える前に、保存していない変更が消えることを確かめるか。
 * 上限を超えたときと保存に失敗したときは、変更を保存できていないので確かめる。
 */
export const needsSwitchConfirm = ({
  overLimit,
  saveFailed,
}: {
  overLimit: boolean;
  saveFailed: boolean;
}): boolean => overLimit || saveFailed;
