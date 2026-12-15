# 記事の図は、元データ入りの SVG を content/figures/ に置いて画像の記法で指し、ビルドのときにインラインにし、キャンバスには図の名前だけを渡す

## 決定

- 運営者はキャンバスから書き出した元データ入りの SVG を `apps/web/src/content/figures/` に置き、記事の Markdown から画像の記法で指す。
- ビルドは SVG を記事にインラインで入れて色をトークンに渡し、`/figures/` にも変えずに出力する。
- 記事の図から開くキャンバスには、URL ではなく図の名前だけ（`?figure=<名前>`）を渡す。

## 理由（Why）

- 元データ入りの SVG の 1 枚を置けば、ビルドにブラウザが要らず、運営者がキャンバスで開いて描き直せる。
- インラインにすると、図の背景と線の色がページのトークンとそろい、JavaScript なしで読める。
- 名前だけを渡すと、URL の値で `/figures/` のほかのパスとほかの origin を指せなくなる。

## 捨てた案とトレードオフ

- **不採用案:** `<img>` で置く案は、図の背景の色がページのトークンとそろわないので採らない。
- **不採用案:** 図のファイルを置いてビルドで SVG にする案は、draw.io の図をブラウザなしで SVG にする手段を確認しておらず、Excalidraw は Node だけで SVG を作る形が動かなかったので採らない。
- **不採用案:** キャンバスが任意の URL の図を読み込む案は、他人が用意した図を URL を開かせるだけで読み込ませられるので採らない。
- **受け入れた制約:** ビルドの置き換えは draw.io と Excalidraw が書き出す SVG の形に依るので、エディタのバージョンが上がったら確認し直す。
- **受け入れた制約:** 図の名前を変えると、記事の Markdown と訪問者が保存した「キャンバスで開く」のリンクが古い名前を指す。

## 見直す条件

- 他人が用意した図を読み込む機能を足すときは、名前だけを渡す判断を決め直す。
- draw.io と Excalidraw の図を、ブラウザなしで SVG にできると確認したときは、置くファイルの形を決め直す。

## 関連

- [キャンバスの Design Doc](../design/features/canvas/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [canvas-tools](canvas-tools.md)
- [figures-package](figures-package.md)
- [third-party-assets-in-figures](third-party-assets-in-figures.md)
- [playground-origin-boundary](playground-origin-boundary.md)
