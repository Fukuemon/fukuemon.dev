# 訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない

## 決定

- 訪問者の Go のプログラムは、`go-sandbox.fukuemon.dev` から配る sandbox の iframe の中の Web Worker で動かす。
- iframe には `allow-same-origin` を付けない。
- iframe の文書の CSP で `connect-src` を許さず、同じ origin へのものも含めて HTTP のリクエストを送らせない。

## 理由（Why）

- コンパイルした Go のコードが `syscall/js` で、プレイグラウンドのストレージと外に届かないようにする。
- 配信の設定の誤りで iframe に `allow-same-origin` が付いても、`play.fukuemon.dev` のストレージに届かないように、別のサブドメインから配る。

## 捨てた案とトレードオフ

- **不採用案:** 同じ origin への HTTP のリクエストだけを通す案は、sandbox の iframe が opaque な origin になり、配信が CORS のヘッダを返さないと応答を読めないので採らない。
- **不採用案:** ページと同じ origin の Web Worker で `fetch` を差し替える案は、`syscall/js` から `XMLHttpRequest`、`WebSocket`、IndexedDB に届くので採らない。
- **不採用案:** sandbox の文書を別の登録ドメインから配る案は、ドメインの費用と、Cloudflare のゾーンと Terraform の管理が増えるので採らない。
- **受け入れた制約:** 記事の Go のコードは、HTTP のクライアントで外の API も `play.fukuemon.dev` のパスも呼べない。
- **受け入れた制約:** sandbox の文書を配るホスト名と Worker、そのレスポンスヘッダ（CSP、COEP、CORP）を保つ。

## 見直す条件

- Go のコードを、`syscall/js` を呼べない形で動かすようになったとき。
- 記事で、Go の HTTP のクライアントを題材にすることになったとき。

## 関連

- [Go の実行環境](../../packages/go-runtime/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [playground-as-one-app](playground-as-one-app.md)
