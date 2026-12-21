# @fukuemon/sql-runtime

訪問者の SQL を PGlite で実行し、結果の形にして返す。
PGlite を Web Worker で動かす実装は `@fukuemon/sql-runtime/worker` にある。
`apps/playground` と `@fukuemon/runtime-bridge` が使う。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使う

```ts
import { createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

const database = createBrowserDatabase({ initialSql: "create table t (id int);" });
const response = await database.run("select * from t");
```

| コマンド                                            | 用途                 |
| --------------------------------------------------- | -------------------- |
| `pnpm --filter @fukuemon/sql-runtime run test`      | 単体テスト（Vitest） |
| `pnpm --filter @fukuemon/sql-runtime run typecheck` | 型のチェック         |
