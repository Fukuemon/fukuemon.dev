# @fukuemon/playground-project

記事に埋め込むプレイグラウンドのプロジェクト JSON と、運営者が書く `playground.json` の型と schema を持つ。  
`apps/web` のビルドと `apps/playground` が使う。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

```ts
import { isEmbedId, playgroundProjectSchema } from "@fukuemon/playground-project";

const project = playgroundProjectSchema.parse(json);
```

| コマンド                                                   | 用途                 |
| ---------------------------------------------------------- | -------------------- |
| `pnpm --filter @fukuemon/playground-project run test`      | 単体テスト（Vitest） |
| `pnpm --filter @fukuemon/playground-project run typecheck` | 型チェック           |
