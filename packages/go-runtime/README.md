# @fukuemon/go-runtime

訪問者の Go のコードを、WASM で Web Worker の中で実行し、テストする。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使う

WASM はコミットしないので、先にビルドする。
ビルドには、mise で入れた Go を使う。

| コマンド                                           | 用途                                       |
| -------------------------------------------------- | ------------------------------------------ |
| `pnpm --filter @fukuemon/go-runtime run build`     | `go/` を WASM にビルドする                 |
| `pnpm --filter @fukuemon/go-runtime run test`      | 単体テスト（Vitest）と、`go/` の `go test` |
| `pnpm --filter @fukuemon/go-runtime run typecheck` | 型のチェック                               |

- `apps/playground` の `dev` と `build` は、`build` を先に動かす。
