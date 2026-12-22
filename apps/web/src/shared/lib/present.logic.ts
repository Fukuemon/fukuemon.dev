/** value が null か undefined なら投げる。テストで、要素があることを確かめてから使う。 */
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("値が無い");
  return value;
}
