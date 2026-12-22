/**
 * プラットフォームのオブジェクトの偽物を、テストが使うメンバーだけで作る。
 *
 * 渡したメンバーの型は検査する。渡していないメンバーは、呼ぶと実行時に失敗する。
 */
export function fakeOf<T>(members: Partial<T>): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- Window や IDBFactory の全部のメンバーは、偽物に書けない
  return members as T;
}
