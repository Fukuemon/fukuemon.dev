# @fukuemon/e2e

アプリの E2E が共有する Playwright の設定関数、字幕関数、E2E の lint 規則を持つ。  
テスト自体は持たない。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

アプリの package の `devDependencies` に `"@fukuemon/e2e": "workspace:*"` を追加する。

- `@fukuemon/e2e/config`: アプリの `playwright.config.ts` で `previewPort` を使って配信ポートを決め、エビデンスを撮影する設定で `captureConfig` を使って録画設定を追加する。
- `@fukuemon/e2e/caption`: spec で `intro`、`step`、`check` を使って字幕を表示する。
- `@fukuemon/e2e/lint/oxlint-plugin.mjs`: アプリの E2E の `oxlint.e2e.json` で `jsPlugins` に指定する。
- `@fukuemon/e2e/screens`: 画面仕様のスナップショットを撮影する spec で `captureScreenSnapshot` を使って PNG と座標を書き出す。

```ts
import { previewPort } from "@fukuemon/e2e/config";
import { check, intro, step } from "@fukuemon/e2e/caption";
```

E2E の書き方、lint 規則に渡す値、実行方法は [E2E のテスト](../../context/testing/e2e.md) にある。

## lint

このパッケージの字幕関数にも、同じ E2E の lint を適用する。

```sh
pnpm --filter @fukuemon/e2e run lint
```
