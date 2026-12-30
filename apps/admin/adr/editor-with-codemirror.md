# 書く画面の本文の編集に CodeMirror 6 を使い、Markdown の記号を表示し、CSP の style-src に応答ごとの nonce を足す

## 決定

- 執筆アプリの書く画面の本文の編集に、CodeMirror 6 を使う。
- 装飾した見た目で編集する形にせず、Markdown の記号を見ながら書く形にする。
- CodeMirror 6 がページに差し込む `<style>` に対応するため、CSP の `style-src` に応答ごとの nonce を足し、`unsafe-inline` で緩めない。
  - 応答ごとの nonce を Worker から配る手順は未確認である。
  - 出典: [CodeMirror の cspNonce](https://codemirror.net/docs/ref/#view.EditorView^cspNonce)

## 理由（Why）

- 本文を文字列のまま扱うため、記事の原本である Markdown を意図せず書き換えず、新しいフェンス記法を追加しても書く画面の改修が要らない。
- 既存の記事 6 本（シリーズの説明の `index.md` を含む）を何も書かずに Markdown に戻し、末尾の改行をそろえて整形する前の形で比べた結果、全体と frontmatter を分けた本文のみのいずれも差分が 0 本に収まる。
- 見出しや Markdown の記号に色と大きさの区別が付くため、標準の入力欄より長い記事の構造を追いやすい。
- MIT ライセンスで利用でき、必要な機能だけをまとめた読み込む大きさ（gzip）は 177.7 KB に収まる。
- 応答ごとの nonce を `EditorView.cspNonce` に渡すことで、`style-src 'self'` を `unsafe-inline` で緩めずに動作させられる。

## 捨てた案とトレードオフ

- **不採用案:** Tiptap（使う機能は MIT、共同編集などは有料、166.3 KB）は開いた時点で内部表現へ変換するため、何も書かずに Markdown に戻しても差分が出て未対応記法が崩れるので採らない。
  - ファイル全体では 6 本（追加 26 行、削除 22 行）、frontmatter を分けた本文のみでも表のある 1 本（追加 9 行、削除 5 行）に差分が出る。  
    既存の記事 6 本を何も書かずに Markdown に戻し、末尾の改行をそろえて整形する前の形で比べた結果である。
  - HTML のコメント、`<details>`、脚注、チェックの付いた箇条書きなどの未対応記法が変形または消失し、1 文を 1 行で書く規約も改行処理の個別調整が要る。
  - Markdown の読み書き機能は公式文書でベータ扱いとされており、Safari やスマートフォンでの日本語入力の不具合も報告されている。
  - 出典: [Tiptap の Markdown](https://tiptap.dev/docs/editor/markdown)
  - 出典: [Tiptap の不具合 8136](https://github.com/ueberdosis/tiptap/issues/8136)
  - 出典: [Tiptap の不具合 5416](https://github.com/ueberdosis/tiptap/issues/5416)
  - 出典: [Tiptap の不具合 6825](https://github.com/ueberdosis/tiptap/issues/6825)
- **不採用案:** 標準の入力欄（textarea、0.9 KB）は日本語入力もブラウザ標準の動きだが、見出しやコードに視覚的な区別がなく長い記事で現在位置を追いにくいため採らない。
  - 既存の記事 6 本を何も書かずに Markdown に戻し、末尾の改行をそろえて整形する前の形で比べた結果、ファイル全体と frontmatter を分けた本文のみのいずれも差分は 0 本に収まる。
- **不採用案:** Milkdown（MIT、157.7 KB）は ProseMirror 上の変換で差分が出て、公開者が 1 人で資料も少ないため採らない。
  - ファイル全体では 6 本（追加 29 行、削除 23 行）、frontmatter を分けた本文のみでは 1 本（追加 6 行、削除 6 行）に差分が出る。  
    既存の記事 6 本を何も書かずに Markdown に戻し、末尾の改行をそろえて整形する前の形で比べた結果である。
- **不採用案:** Lexical（MIT、111.9 KB）は表と画像の Markdown 変換を自前で足す必要があり、記法を広く扱う `@lexical/mdast` も試験的な機能とされているため採らない。
  - 既存の記事 6 本を何も書かずに Markdown に戻し、末尾の改行をそろえて整形する前の形で比べた結果、`@lexical/markdown` では全体・本文のみとも 1 本（追加 1 行、削除 1 行）に差分が出る。
  - 同じ条件で `@lexical/mdast` を使うと、ファイル全体では 6 本（追加 23 行、削除 17 行）、frontmatter を分けた本文のみでは 1 本（追加 6 行、削除 6 行）に差分が出る。
  - 出典: [@lexical/mdast](https://github.com/facebook/lexical/blob/main/packages/lexical-mdast/README.md)
- **受け入れた制約:** Markdown の記号を見ながら書く形になるため、スマートフォンで表を入力する操作に手間がかかる。
- **受け入れた制約:** 実機で確認したのは iPhone で日本語の入力に問題がないことだけで、iOS とブラウザのバージョン、長文の選択、キーボードの上のボタン、Android は未確認である。
  - スマートフォンでは、iPhone と Android での入力や選択の不具合が報告されている。
  - 出典: [CodeMirror の不具合 1830](https://code.haverbeke.berlin/codemirror/dev/issues/1830)
  - 出典: [CodeMirror の不具合 1826](https://code.haverbeke.berlin/codemirror/dev/issues/1826)
- **受け入れた制約:** CSP の `style-src` に応答ごとの nonce を返す仕組みを Worker 側に備える必要があり、キーボードの上のボタンと `packages/ui` に合わせた枠組みも執筆アプリ側で作る。

## 見直す条件

- iPhone の Safari や Android の Chrome の実機運用で、日本語の変換、長文の選択、カーソル操作に支障が出て、標準の入力欄（textarea）へ切り替える必要が生じたとき。
- 装飾した見た目のまま書く要件が強まり、表の整形や未対応記法の扱いを受け入れてリッチテキスト系のライブラリへ移行する判断をしたとき。

## 関連

- [執筆アプリ（apps/admin）](../DesignDoc.md)
- [記事と .astro の規約](../../../context/conventions/articles.md)
- [admin-app-auth-and-permissions](../../../docs/adr/admin-app-auth-and-permissions.md)
- [drafts-in-private-repo](../../../docs/adr/drafts-in-private-repo.md)
