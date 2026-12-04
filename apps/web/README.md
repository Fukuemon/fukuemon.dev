# apps/web

`fukuemon.dev` のトップ、記事、シリーズ、プレイグラウンドの一覧のページを Astro でビルドし、Worker（`fukuemon-dev`）から配信する。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使う

| コマンド                                     | 用途                                             |
| -------------------------------------------- | ------------------------------------------------ |
| `pnpm --filter @fukuemon/web run dev`        | 開発サーバー                                     |
| `pnpm --filter @fukuemon/web run build`      | `astro build` を `vp run` のキャッシュ付きで流す |
| `pnpm --filter @fukuemon/web run typecheck`  | `astro check` と、E2E の型のチェック             |
| `pnpm --filter @fukuemon/web run test`       | 単体テスト（Vitest）                             |
| `pnpm --filter @fukuemon/web run e2e`        | E2E（Playwright、chromium の project）           |
| `pnpm --filter @fukuemon/web run e2e:garden` | トップの庭の E2E（garden の project）            |
| `pnpm --filter @fukuemon/web run capture`    | 録画と字幕のエビデンスを撮る E2E                 |
| `pnpm --filter @fukuemon/web run lint:e2e`   | E2E のコードの lint                              |

- 原稿の置き場と書き方は [context/conventions.md](../../context/conventions.md) にある。
- テストの種類と spec の置き場は [context/testing.md](../../context/testing.md) にある。
- deploy は CI が行う。条件は [context/operations.md の Deployment Conditions](../../context/operations.md#deployment-conditions) にある。
