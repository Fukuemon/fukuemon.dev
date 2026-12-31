# スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する

## 決定

- スライドはブラウザ内で動かす Marp で作り、テーマはトークンの CSS 変数を参照する CSS で書き、プレビューは Shadow DOM に入れる。
- 書き出し形式は Markdown、トークンの CSS を埋め込んだ単独の HTML、印刷による PDF とし、PPTX は書き出さない。

## 理由（Why）

- テーマがトークンの CSS 変数を参照すると、テーマを生成する処理を持たずに、ライト・ダークおよびサイトの色にそろう。
- プレビューを Shadow DOM に入れると、Marp の CSS がページに適用されない。
- 書き出し形式は、ブラウザ内だけで生成できるものに限る。

## 捨てた案とトレードオフ

- **不採用案**: トークンからテーマの CSS を生成する案は、生成処理を持つことになるため採用しない。
- **不採用案**: トークンと独立したテーマにする案は、スライドの色がサイトのトークンとそろわないため採用しない。
- **不採用案**: PPTX を書き出す案は、marp-cli の変換がブラウザを使い、ブラウザ内だけでは生成できないため採用しない。
- **受け入れた制約**: 単独の HTML にはトークンの CSS を埋め込む。
- **受け入れた制約**: 数式の記法を無効にし、絵文字は OS の絵文字のまま表示するため、数式を使うスライドは作れず、絵文字の見た目は OS ごとに異なる。

## 見直す条件

- marp-core の v5 が安定版になったときは、バージョンを上げるかを決め直す。
- ブラウザ内だけで PPTX を生成できる手段ができたときは、PPTX を書き出さない判断を決め直す。

## 関連

- [スライドの Design Doc](../design/features/slides/DesignDoc.md)
- [fukuemon.dev PRD](../PRD.md)
- [slides-package](slides-package.md)
- [published-slides-as-static-pages](published-slides-as-static-pages.md)
- 出典: [marp-core の README](https://github.com/marp-team/marp-core/blob/01ef3a4ef0888403097e2c8f7988ea71c460cf97/README.md)
