# mermaid の図を、ビルドでも島でも Pele で SVG にする

## 決定

- `mermaid` のコードフェンスはビルド時に Pele で SVG に変換し、island を追加するときも Pele で描画する。
- `pele` のバージョンは範囲指定にせず 1 つに固定し、図の書体は Pele が幅を計測する Arial と同じ字幅の書体（`Arial, Helvetica, sans-serif`）にする。

## 理由（Why）

- `rehype-mermaid` や `mermaid-cli` と違い、ビルドと CI で Chromium やヘッドレスブラウザを用意せずに済む。
- 出力する SVG が CSS 変数を参照するため、1 枚の SVG のままライトとダークの両方の配色に対応できる。
- ビルド時と island で同じエンジンと固定バージョンを使う方針により、図の見た目がそろい、Pele の更新でも変わらない。

## 捨てた案とトレードオフ

- **不採用案**: `rehype-mermaid` や `mermaid-cli` で SVG にする案は、ビルドと CI に Chromium の実行環境が必要になり、テーマごとに色を差し替える処理が増えるため採用しない。
- **受け入れた制約**: Mermaid 本体とレイアウトが異なるため GitHub プレビューと見た目が変わり、Pele が対応しない記法を使うとビルドが失敗する。

## 見直す条件

- Pele が対応しない図の種類や記法が記事で必須になり、回避できなくなったとき。
- Mermaid がヘッドレスブラウザなしで同期的に CSS 変数対応の SVG を出力できるようになったとき。

## 関連

- [サイト（apps/web）](../DesignDoc.md)
- [記事と .astro の規約](../../../context/conventions/articles.md)
- [スタイリングの規約](../../../context/conventions/styling.md)
- [技術スタック](../../../context/tech-stack.md)
- 出典: [Pele](https://pele.run/)
