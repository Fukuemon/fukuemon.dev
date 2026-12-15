# プレイグラウンドを 1 つのアプリとして play.fukuemon.dev の 1 つの Worker に置く

## 決定

- プレイグラウンドの全てのツールのページを、`play.fukuemon.dev` の 1 つの Worker に置く。
- ページが使う配信のうち、Go の sandbox の文書と、シェルから外への HTTP 中継とイメージは、別のホスト名と Worker に置く。
- コードを動かさないツールは、ツールごとにパスとページを分ける。

## 理由（Why）

- 訪問者から見て、プレイグラウンドを 1 つの場所にする。
- ツールの間で、訪問者が保存したデータを同じ origin で共有する。
- ツールを足しても、ツールのページを置く Worker とホスト名が増えない。

## 捨てた案とトレードオフ

- **不採用案:** コードを動かすツールだけをサブドメインに置き、ほかを `fukuemon.dev` に置く案は、プレイグラウンドが 2 つの origin に分かれ、ツールの間で保存したデータを使えないので採らない。
- **不採用案:** ツールごとにサブドメインを割り当てる案は、Worker とホスト名がツールの数だけ増え、ツールの間で保存したデータを使えないので採らない。
- **受け入れた制約:** プレイグラウンドの Worker は、パスごとに違うレスポンスヘッダを返す。
- **受け入れた制約:** cross-origin isolation を求めるツールと、別の origin のページを iframe で読むツールは、同じ画面に並べられない。

## 見直す条件

- ツールの間で、訪問者が保存したデータを共有しなくなったとき。

## 関連

- [プレイグラウンド](../../apps/playground/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [playground-origin-boundary](playground-origin-boundary.md)
- [go-sandbox-origin](go-sandbox-origin.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
