# E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く

## 決定

- E2E は開くアプリの `apps/<アプリ>/e2e` に置く。
- `packages/e2e` には字幕の関数、E2E の lint の規則、Playwright 設定の共通関数、画面仕様書のスナップショットの撮影と構成要素の対応表の処理だけを置く。
- アプリをまたぐテストは最初に開くアプリの E2E に置き、カタログの E2E は `packages/ui/e2e` に置く。

## 理由（Why）

- アプリを追加しても E2E の配置先を追加するだけで済み、共有するファイルを移動せずに済む。
- 字幕の関数と E2E の lint の規則はアプリの画面に依存しないため、アプリの E2E の間で 1 つに保てる。

## 捨てた案とトレードオフ

- **不採用案**: 全てのアプリの E2E を `packages/e2e` に置く案は、1 つの package の設定がサイトとプレイグラウンドの 2 つの配信を扱うため採用しない。
- **不採用案**: 全てを `apps/web/e2e` に移して `packages/e2e` を削除する案は、ほかのアプリの E2E を追加するときに字幕の関数と lint の規則を移し直すことになるため採用しない。
- **不採用案**: `apps/<アプリ>/e2e` をそれぞれ workspace の package にする案は、アプリの `astro check` がディレクトリを走査するため、E2E を除外する設定が結局必要になり採用しない。
- **受け入れた制約**: アプリの tsconfig、knip、lint の設定に E2E の扱いを追加する。

## 見直す条件

- `packages/e2e` を使うアプリの E2E が 1 つだけのまま、ほかのアプリの E2E を追加する予定がなくなったとき。

## 関連

- [E2E の共有の層（packages/e2e）](../../packages/e2e/DesignDoc.md)
- [E2E のテスト](../../context/testing/e2e.md)
- [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md)
