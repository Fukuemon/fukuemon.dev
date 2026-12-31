# @fukuemon/runtime-bridge

実行環境を登録するインターフェースと、訪問者の Node コードからの DB 接続をページの PGlite に接続する処理を持つ。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

```ts
import { createRuntimeBridge } from "@fukuemon/runtime-bridge";

const bridge = createRuntimeBridge();
bridge.register("sql", database);
bridge.register("node", runtime);
await bridge.ready();
```

中継スクリプトを文字列にバンドルする Vite プラグインを、利用側の `vite.config` と `vitest.config` に登録する。

```ts
import { runtimeScripts } from "@fukuemon/runtime-bridge/vite";

export default defineConfig({ plugins: [runtimeScripts()] });
```

| コマンド                                               | 用途                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| `pnpm --filter @fukuemon/runtime-bridge run test`      | 単体テスト（Vitest）                                            |
| `pnpm --filter @fukuemon/runtime-bridge run typecheck` | 型チェック（`src/relay/` と `vite.ts` は `tsconfig.node.json`） |
