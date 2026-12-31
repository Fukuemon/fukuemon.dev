# apps/web

`fukuemon.dev` のトップ、記事、シリーズ、プレイグラウンド一覧ページを Astro でビルドし、Worker（`fukuemon-dev`）から配信する。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

| コマンド                                     | 用途                                                 |
| -------------------------------------------- | ---------------------------------------------------- |
| `pnpm --filter @fukuemon/web run dev`        | 開発サーバー                                         |
| `pnpm --filter @fukuemon/web run build`      | `astro build` を `vp run` のキャッシュ付きで実行する |
| `pnpm --filter @fukuemon/web run typecheck`  | `astro check` と E2E の型チェック                    |
| `pnpm --filter @fukuemon/web run test`       | 単体テスト（Vitest）                                 |
| `pnpm --filter @fukuemon/web run e2e`        | E2E テスト（Playwright、chromium の project）        |
| `pnpm --filter @fukuemon/web run e2e:garden` | トップの庭の E2E テスト（garden の project）         |
| `pnpm --filter @fukuemon/web run capture`    | 録画と字幕のエビデンスを撮る E2E テスト              |
| `pnpm --filter @fukuemon/web run lint:e2e`   | E2E コードの lint                                    |

- 原稿の配置先と書き方は [context/conventions.md](../../context/conventions.md) にある。
- テストの種類と spec の配置先は [context/testing.md](../../context/testing.md) にある。
- deploy は CI が行う。条件は [context/operations.md の Deployment Conditions](../../context/operations.md#deployment-conditions) にある。
