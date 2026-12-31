# @fukuemon/go-runtime

訪問者の Go コードを WASM で Web Worker 内で実行し、テストする。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

WASM はコミットしないため、先にビルドする。  
ビルドには mise でインストールした Go を使う。

| コマンド                                           | 用途                                      |
| -------------------------------------------------- | ----------------------------------------- |
| `pnpm --filter @fukuemon/go-runtime run build`     | `go/` を WASM にビルドする                |
| `pnpm --filter @fukuemon/go-runtime run test`      | 単体テスト（Vitest）と `go/` の `go test` |
| `pnpm --filter @fukuemon/go-runtime run typecheck` | 型チェック                                |
