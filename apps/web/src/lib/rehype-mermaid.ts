import type { Element, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import { render } from "pele";
import { replaceFences } from "./rehype-fence";

/**
 * Pele は Node では書体を測れず、組み込みの Arial の字幅で箱の大きさを決める。
 * 表示の書体を同じ字幅のものにしないと、文字が箱からはみ出す (apps/web/adr/mermaid-with-pele.md)。
 */
const FONT = "Arial, Helvetica, sans-serif";

/**
 * `mermaid` のコードフェンスを、ビルド時に Pele で SVG へ置き換える。
 * 色は Pele の CSS 変数に任せ、site.css がトークンへ対応させる。
 * Expressive Code より前に実行し、素の `<pre><code>` のまま拾う。
 */
export function rehypeMermaid() {
  return (tree: Root) => {
    let n = 0;
    replaceFences(tree, "mermaid", (source) => toSvg(source, `mermaid-${n++}`));
  };
}

function toSvg(source: string, idPrefix: string): Element {
  // 図の中の外部の画像を描くと、読者のブラウザが第三者のホストへ取りに行く。図の中のリンクは Pele のデフォルトのまま許す
  const { svg } = render(source, { fontFamily: FONT, idPrefix, images: false });
  const el = fromHtml(svg, { fragment: true }).children.find(
    (c): c is Element => c.type === "element",
  );
  if (!el) {
    throw new Error(`Pele が SVG の要素を返さなかった: ${idPrefix} (${source.split("\n")[0]})`);
  }
  return el;
}
