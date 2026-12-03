# ADR-0003: E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く

E2E は開くアプリの `apps/<アプリ>/e2e` に置き、`packages/e2e` には字幕の関数、E2E の lint の規則、Playwright の設定の共通の関数だけを残す。  
アプリをまたぐテストは最初に開くアプリの E2E に、カタログの E2E は `packages/ui/e2e` に置く。  
アプリを足しても置き場を足すだけで済み、共有するファイルを動かさずに済むためである。

## Considered Options

- 全てのアプリの E2E を `packages/e2e` に置く: 1 つの package の config が、サイトとプレイグラウンドの 2 つの配信を扱うので、やめた。
