/** value が null か undefined なら投げる。要素の位置と大きさのように、あるはずの値を使う前に確かめる。 */
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("値が無い");
  return value;
}
