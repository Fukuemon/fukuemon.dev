/**
 * セマンティックトークンの色を、ブラウザが解決した色の文字列で返す。
 * 画面のコードがトークンの色を当てているかを、クラス名ではなく描画された色で確かめるために使う。
 *
 * @param token - `--app-color-` に続く名前（例: `surface`）
 * @returns `getComputedStyle` が返す色の文字列
 * @throws トークンが解決できないとき。未定義の名前は、無効な色として黙って既定の色になるので、先に止める
 */
export function tokenColor(token: string): string {
  const defined = getComputedStyle(document.documentElement)
    .getPropertyValue(`--app-color-${token}`)
    .trim();
  if (defined === "") throw new Error(`--app-color-${token} が定義されていない`);
  const probe = document.createElement("span");
  probe.style.color = `var(--app-color-${token})`;
  document.body.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

/**
 * 要素から祖先をたどり、最初に塗りのある背景の色を返す。
 *
 * @param element - 起点の要素
 * @returns 塗りのある背景の色。祖先のどれにも塗りが無ければ、何も塗らない要素の背景の色
 */
export function backgroundOf(element: Element): string {
  const probe = document.createElement("span");
  document.body.append(probe);
  const unpainted = getComputedStyle(probe).backgroundColor;
  probe.remove();
  for (let node: Element | null = element; node; node = node.parentElement) {
    const { backgroundColor } = getComputedStyle(node);
    if (backgroundColor !== unpainted) return backgroundColor;
  }
  return unpainted;
}
