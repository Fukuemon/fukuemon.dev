# E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く

## 決定

- E2E は、開くアプリの `apps/<アプリ>/e2e` に置く。
- `packages/e2e` には、字幕の関数、E2E の lint の規則、Playwright 設定の共通関数だけを置く。
- アプリをまたぐテストは最初に開くアプリの E2E に置き、カタログの E2E は `packages/ui/e2e` に置く。

## 理由（Why）

- アプリを足しても、E2E の置き場を足すだけで済み、共有するファイルを動かさずに済む。
- 字幕の関数と E2E の lint の規則はアプリの画面に依らないので、アプリの E2E の間で 1 つに保てる。

## 捨てた案とトレードオフ

- **不採用案:** 全てのアプリの E2E を `packages/e2e` に置く案は、1 つの package の設定がサイトとプレイグラウンドの 2 つの配信を扱うので採らない。
- **不採用案:** 全てを `apps/web/e2e` に移して `packages/e2e` を消す案は、ほかのアプリの E2E を足すときに字幕の関数と lint の規則を移し直すことになるので採らない。
- **不採用案:** `apps/<アプリ>/e2e` をそれぞれ workspace の package にする案は、アプリの Tailwind と `astro check` がディレクトリを走査するので、E2E を外す設定が結局要る。
- **受け入れた制約:** アプリの tsconfig、Tailwind の走査、knip、lint の設定に、E2E の扱いを足す。

## 見直す条件

- `packages/e2e` を使うアプリの E2E が 1 つだけのまま、ほかのアプリの E2E を足す予定がなくなったとき。

## 関連

- [E2E の共有の層（packages/e2e）](../../packages/e2e/DesignDoc.md)
- [E2E のテスト](../../context/testing/e2e.md)
- [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md)
