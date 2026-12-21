# @fukuemon/runtime-bridge

実行環境を登録する口と、訪問者の Node のコードの DB の接続を、ページの PGlite につなぐ処理を持つ。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使う

```ts
import { createRuntimeBridge } from "@fukuemon/runtime-bridge";

const bridge = createRuntimeBridge();
bridge.register("sql", database);
bridge.register("node", runtime);
await bridge.ready();
```

中継のスクリプトを文字列に束ねる Vite の plugin を、使う側の `vite.config` と `vitest.config` に登録する。

```ts
import { runtimeScripts } from "@fukuemon/runtime-bridge/vite";

export default defineConfig({ plugins: [runtimeScripts()] });
```

| コマンド                                               | 用途                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------- |
| `pnpm --filter @fukuemon/runtime-bridge run test`      | 単体テスト（Vitest）                                              |
| `pnpm --filter @fukuemon/runtime-bridge run typecheck` | 型のチェック（`src/relay/` と `vite.ts` は `tsconfig.node.json`） |
