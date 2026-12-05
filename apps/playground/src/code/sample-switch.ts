/**
 * サンプルを切り替える前に、保存していない変更が消えることを確かめるか。
 * 上限を超えたとき、保存に失敗したとき、訪問者の変更を保存できていないとき、DB を変える SQL を実行したときに確かめる。
 */
export const needsSwitchConfirm = ({
  overLimit,
  saveFailed,
  savePending,
  databaseWritten = false,
}: {
  overLimit: boolean;
  saveFailed: boolean;
  savePending: boolean;
  /** SQL だけの画面で、DB を変える SQL を実行したか。サンプルの DB はメモリにしか無く、切り替えると消える。 */
  databaseWritten?: boolean;
}): boolean => overLimit || saveFailed || savePending || databaseWritten;
