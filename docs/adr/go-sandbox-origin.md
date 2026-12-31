# 訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない

## 決定

- 訪問者の Go のプログラムは `go-sandbox.fukuemon.dev` から配信する sandbox の iframe 内の Web Worker で実行する。
- iframe には `allow-same-origin` を付けない。
- iframe の文書の CSP で `connect-src` を許可せず、同じ origin へのリクエストも含めて HTTP リクエストを送らせない。

## 理由（Why）

- コンパイルした Go のコードが `syscall/js` でプレイグラウンドのストレージと外部にアクセスできないようにするため。
- 配信設定の誤りで iframe に `allow-same-origin` が付いても `play.fukuemon.dev` のストレージにアクセスできないように、別のサブドメインから配信するため。

## 捨てた案とトレードオフ

- **不採用案**: 同じ origin への HTTP リクエストだけを通す案は、sandbox の iframe が opaque な origin になり、配信側が CORS ヘッダを返さないとレスポンスを読めないため採用しない。
- **不採用案**: ページと同じ origin の Web Worker で `fetch` を差し替える案は、`syscall/js` から `XMLHttpRequest`、`WebSocket`、IndexedDB にアクセスできるため採用しない。
- **不採用案**: sandbox の文書を別の登録ドメインから配信する案は、ドメインの費用と、Cloudflare のゾーンと Terraform の管理が増えるため採用しない。
- **受け入れた制約**: 記事の Go のコードは、HTTP クライアントで外部 API も `play.fukuemon.dev` のパスも呼べない。
- **受け入れた制約**: sandbox の文書を配信するホスト名と Worker、そのレスポンスヘッダ（CSP、COEP、CORP）を保つ。

## 見直す条件

- Go のコードを `syscall/js` を呼べない形で実行するようになったとき。
- 記事で Go の HTTP クライアントを題材にすることになったとき。

## 関連

- [Go の実行環境](../../packages/go-runtime/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [playground-as-one-app](playground-as-one-app.md)
