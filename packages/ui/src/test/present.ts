/** value が null か undefined なら投げる。テストで、要素があることを確かめてから使う。 */
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("値が無い");
  return value;
}

/** value が HTML の要素でなければ投げる。 */
export function htmlElement(value: unknown): HTMLElement {
  if (!(value instanceof HTMLElement)) throw new Error("HTML の要素でない");
  return value;
}

/** value が SVG の要素でなければ投げる。 */
export function svgElement(value: unknown): SVGElement {
  if (!(value instanceof SVGElement)) throw new Error("SVG の要素でない");
  return value;
}
