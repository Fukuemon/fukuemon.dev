/**
 * サンプルを切り替える前に、保存していない変更が消えることを確かめるか。
 * 上限を超えたとき、保存に失敗したとき、訪問者の変更を保存できていないとき、DB を変える SQL を実行したとき、
 * SQL を実行している間、トランザクションを開いたままにしている間に確かめる。
 */
export const needsSwitchConfirm = ({
  overLimit,
  saveFailed,
  savePending,
  databaseWritten = false,
  running = false,
  inTransaction = false,
}: {
  overLimit: boolean;
  saveFailed: boolean;
  savePending: boolean;
  /** SQL だけの画面で、DB を変える SQL を実行したか。サンプルの DB はメモリにしか無く、切り替えると消える。 */
  databaseWritten?: boolean;
  /** SQL を実行している間か。実行中の SQL が DB を変える途中でも確認なしで捨てないようにする。 */
  running?: boolean;
  /** トランザクションを開いたままにしている間か。開いている間は検出用の SQL を実行しないため、閉じて判定するまで確認を出す。 */
  inTransaction?: boolean;
}): boolean =>
  overLimit || saveFailed || savePending || databaseWritten || running || inTransaction;
