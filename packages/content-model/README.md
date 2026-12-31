# @fukuemon/content-model

記事とシリーズの schema、相互参照のグラフ、シリーズの構造のチェック、目次の組み立てを持つ。  
Astro に依存しないため、データソースを問わずに使える。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

利用側の package の `dependencies` に `"@fukuemon/content-model": "workspace:*"` を追加し、パッケージの `.` から import する。

```ts
import { articleSchema, seriesSchema } from "@fukuemon/content-model";
```

- schema は Astro の content collection の `schema` に渡す。
- 相互参照のグラフを構築する関数には、下書きを含む全ての記事を渡す。
- 公開する関数と型の一覧は `src/index.ts` にある。

記事の書き方は [context/conventions/articles.md の「記事の本文」](../../context/conventions/articles.md#記事の本文) に、著者が守る不変条件は [context/domain/content.md](../../context/domain/content.md) にある。

## テスト

```sh
pnpm --filter @fukuemon/content-model test
```
