// sign.svg は viewBox と、輪郭を塗った path を 1 本だけ持つ形にする。置く側の CSS は塗りの色（fill）だけを付けるので、線（stroke）で描いた SVG は字の形に表示されない。
// 描画ツールで書き出した SVG は、作者名や書き出し先のパスのようなメタデータを落としてから置く。
// 今の輪郭は書体 Great Vibes（SIL Open Font License 1.1）から取り出した。全文は OFL.txt にあり、出典は https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/OFL.txt である。書体のファイルはリポジトリにもサイトにも置かない。
// 運営者の自筆の署名に替えたら、OFL.txt と、このライセンスの 2 行と、ルートの README.md の License の節の書体の 2 行を消す。

/**
 * 署名の SVG のファイルの中身を、HTML に置く `<svg>` の文字列にする。
 * 中身は変えずに通し、最初の `<svg>` に `className` の class と、読み上げから隠す属性だけを足す。
 * 読み上げの名前は、署名を置く側（ヘッダーのロゴのリンクなど）が持つ。
 */
export function signSvg(source: string, className = "sign"): string {
  return source
    .trim()
    .replace(/<svg\b/, `<svg class="${className}" aria-hidden="true" focusable="false"`);
}
