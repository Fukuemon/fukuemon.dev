/** value が null か undefined なら投げる。添字の参照のように、型では無いことを否定できない値を使う前に確かめる。 */
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("値が無い");
  return value;
}
