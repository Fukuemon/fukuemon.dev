# Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドする

## 決定

- 訪問者の Go のコードは、`cmd/compile` と `cmd/link` を js/wasm にした WASM でブラウザの中でコンパイルとリンクする。
- ビルドしたプログラムの WASM は Web Worker で動かし、`@fukuemon/go-runtime` の現行実装である Yaegi からの移行対象とする。
- 外部のモジュール（`go get`）は対象にせず、標準ライブラリのみを扱う。

## 理由（Why）

- 言語仕様と標準ライブラリが手元の Go と同じになり、インタプリタでは動かない `iter` とジェネリックな関数の一部が動く。
- 訪問者のコードをサイトのサーバーへ送らずにブラウザの中だけでビルドと実行を完結できる。
- コンパイルしたプログラムとして実行するため、インタプリタ実行より計算の多いコードを速く動かせる。

## 捨てた案とトレードオフ

- **不採用案:** Yaegi のインタプリタの WASM で動かす案は、初期取得が小さい一方、`iter` や一部のジェネリック関数が動かないため採らない。
- **不採用案:** TinyGo のサーバーコンパイルを使う案は、出力 WASM が小さい一方、訪問者のコードをサーバーへ送らない条件に反するため採らない。
- **受け入れた制約:** コンパイラとリンカおよび標準ライブラリの取得量が増え、保存から再実行までのビルド時間が生じ、`syscall/js` 対策の隔離も必要になる。

## 見直す条件

- Go のインタプリタが `iter` やジェネリクスを含む手元の Go と同等の言語機能へ追いついたときに見直す。
- ブラウザ内でビルドするための標準ライブラリ一式の配信サイズやビルド時間が、記事体験の許容範囲を超えたときに見直す。

## 関連

- [Go の実行環境](../DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [技術スタック](../../../context/tech-stack.md)
- [go-sandbox-origin](../../../docs/adr/go-sandbox-origin.md)
- [no-reader-identity](../../../docs/adr/no-reader-identity.md)
- [shared-pglite](../../../docs/adr/shared-pglite.md)
- 出典: [net/net_fake.go](https://github.com/golang/go/blob/go1.26.4/src/net/net_fake.go)
