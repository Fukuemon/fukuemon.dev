# @fukuemon/node-runtime

訪問者の Node と npm を unkernel で動かし、ファイル、プロセス、ポート、HTTP とコンソールの記録を store と関数で公開する。
`apps/playground` と `@fukuemon/runtime-bridge` が使う。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使う

```ts
import { bootUnkernelRuntime, createUnkernelBackend } from "@fukuemon/node-runtime/unkernel";

const backend = createUnkernelBackend({
  materialId: "node-http",
  imagesBaseUrl: "https://runtime-images.fukuemon.dev/images",
  previewOrigin: "https://preview.fukuemon.dev",
});
const runtime = await bootUnkernelRuntime(backend, { files: { "index.js": "console.log(1)" } });
const process = await runtime.processes.start("node", ["index.js"], { name: "index" });
```

| コマンド                                             | 用途                                                 |
| ---------------------------------------------------- | ---------------------------------------------------- |
| `pnpm --filter @fukuemon/node-runtime run test`      | 単体テスト（Vitest）                                 |
| `pnpm --filter @fukuemon/node-runtime run typecheck` | 型のチェック（`src/guest/` は `tsconfig.node.json`） |
