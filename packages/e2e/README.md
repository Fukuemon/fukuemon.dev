# @fukuemon/e2e

アプリの E2E が共有する、Playwright の設定の関数、字幕の関数、E2E の lint の規則を持つ。
テストは持たない。
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

アプリの package の `devDependencies` に `"@fukuemon/e2e": "workspace:*"` を足す。

- `@fukuemon/e2e/config`: アプリの `playwright.config.ts` が配信のポートを `previewPort` で決め、エビデンスを撮る config が `captureConfig` で録画の設定を足す。
- `@fukuemon/e2e/caption`: spec が字幕を `intro`、`step`、`check` で出す。
- `@fukuemon/e2e/lint/oxlint-plugin.mjs`: アプリの E2E の `oxlint.e2e.json` が `jsPlugins` に書く。
- `@fukuemon/e2e/screens`: 画面仕様のスナップショットを撮る spec が `captureScreenSnapshot` で PNG と座標を書く。

```ts
import { previewPort } from "@fukuemon/e2e/config";
import { check, intro, step } from "@fukuemon/e2e/caption";
```

E2E の書き方、lint の規則に渡す値、流し方は [E2E のテスト](../../context/testing/e2e.md) にある。

## lint

このパッケージの字幕の関数にも、同じ E2E の lint を当てる。

```sh
pnpm --filter @fukuemon/e2e run lint
```
