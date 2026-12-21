# スライドのエディタを Marp で作り、テーマの CSS からトークンの CSS 変数を参照する

## 決定

- スライドはブラウザの中で動かす Marp で作り、テーマはトークンの CSS 変数を参照する CSS で書き、プレビューは Shadow DOM に入れる。
- 書き出しは Markdown、トークンの CSS を埋め込んだ単独の HTML、印刷での PDF にし、PPTX は書き出さない。

## 理由（Why）

- テーマがトークンの CSS 変数を参照すると、テーマを生成する処理を持たずに、ライトとダークとサイトの色にそろう。
- プレビューを Shadow DOM に入れると、Marp の CSS がページに当たらない。
- 書き出しの形式は、ブラウザの中だけで作れるものに限る。

## 捨てた案とトレードオフ

- **不採用案:** トークンからテーマの CSS を生成する案は、生成の処理を持つことになるので採らない。
- **不採用案:** トークンと独立したテーマにする案は、スライドの色がサイトのトークンとそろわないので採らない。
- **不採用案:** PPTX を書き出す案は、marp-cli の変換がブラウザを使い、ブラウザの中だけでは作れないので採らない。
- **受け入れた制約:** 単独の HTML には、トークンの CSS を埋め込む。
- **受け入れた制約:** 数式の記法を無効にし、絵文字は OS の絵文字のまま出すので、数式を使うスライドは作れず、絵文字の見た目は OS ごとに違う。

## 見直す条件

- marp-core の v5 が安定版になったときは、バージョンを上げるかを決め直す。
- ブラウザの中だけで PPTX を作れる手段ができたときは、PPTX を書き出さない判断を決め直す。

## 関連

- [スライドの Design Doc](../design/features/slides/DesignDoc.md)
- [fukuemon.dev PRD](../PRD.md)
- [slides-package](slides-package.md)
- [published-slides-as-static-pages](published-slides-as-static-pages.md)
- 出典: [marp-core の README](https://github.com/marp-team/marp-core/blob/01ef3a4ef0888403097e2c8f7988ea71c460cf97/README.md)
