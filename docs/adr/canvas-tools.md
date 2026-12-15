# キャンバスを、構成図の draw.io の Embed Mode と、手描きの図の Excalidraw の、別のパスの 2 つのツールにする

## 決定

- 構成図は `embed.diagrams.net` を iframe で読み込む draw.io で、手描きの図はバンドルして自分のページから配る Excalidraw で描き、2 つを `play.fukuemon.dev` の別のパスに置く。
- どちらのパスにも cross-origin isolation のヘッダを返さない。
- クラウドのアイコンは draw.io の内蔵のライブラリ（`libs=aws4;gcp2`）を使い、Excalidraw には配らない。

## 理由（Why）

- 運営者は、AWS と Google Cloud のアイコンを使う構成図と、手描きの図の両方を描く。
- draw.io の Embed Mode は、isolation のヘッダを返すパスで初期化のメッセージを返さず、公式は `embed.diagrams.net` での埋め込みだけをサポートする。
- クラウドのアイコンを自分で再配布する条件を、確認できていない。

## 捨てた案とトレードオフ

- **不採用案:** draw.io だけにする案は、手描きの図を描けないので採らない。
- **不採用案:** Excalidraw だけにする案は、クラウドのアイコンを自分で配ることになるので採らない。
- **不採用案:** tldraw は、本番でライセンスキーが要り、hobby license は審査があって透かしを出すので採らない。
- **不採用案:** draw.io を自分のサイトから配る案は、公式が Embed Mode を `embed.diagrams.net` でだけサポートするので採らない。
- **受け入れた制約:** draw.io のツールは `embed.diagrams.net` が止まると使えず、PDF への書き出しで図が draw.io のサーバーに送られる見込みがある。
- **受け入れた制約:** draw.io のツールは、isolation のヘッダを返すコードの実行環境と同じページに並べられない。

## 見直す条件

- draw.io の Embed Mode が、自分のサイトからの配信か isolation のヘッダを返すパスで公式にサポートされたときは、配信元とパスを決め直す。
- クラウドのアイコンの再配布の条件を確認できたときは、Excalidraw にアイコンを配らない判断を決め直す。

## 関連

- [キャンバスの Design Doc](../design/features/canvas/DesignDoc.md)
- [fukuemon.dev PRD](../PRD.md)
- [cross-origin-isolation-scope](cross-origin-isolation-scope.md)
- [playground-as-one-app](playground-as-one-app.md)
- [third-party-assets-in-figures](third-party-assets-in-figures.md)
- 出典: [draw.io: Embed mode](https://www.drawio.com/docs/reference/embed-mode/)
- 出典: [tldraw: License key](https://tldraw.dev/sdk-features/license-key)
