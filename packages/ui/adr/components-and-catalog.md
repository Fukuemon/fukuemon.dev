# packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする

## 決定

- ドメインを持たない Base（`src/base/`）と Case（`src/case/`）のコンポーネントを React で実装して `@fukuemon/ui` に置き、Domain のコンポーネントは各アプリ側に置く。
- Astro のページは原則 `client:*` を付けずに静的な HTML として描画し、操作に JavaScript が必要な箇所だけ island にする。
- カタログには `packages/ui` の Storybook を使い、a11y、docs、themes、vitest、pseudo-states のアドオンで検証する。

## 理由（Why）

- 静的なコンポーネントと動的なコンポーネントを共に React で書けば、同じコンポーネントを Astro と React の双方で二重に実装せずに済む。
- `apps/web` と `apps/playground` の双方が `workspace:*` で直接 TypeScript のまま参照し、同じコンポーネントで画面を構成できる。
- Storybook を `packages/ui` に置くと、アプリの構築と切り離して各コンポーネントの見た目とアクセシビリティを Vitest で自動検査できる。

## 捨てた案とトレードオフ

- **不採用案**: 静的なコンポーネントを Astro で書き island のみ React にする案は、同じ UI を 2 種類の技術で保守し、Storybook で Astro コンポーネントを開く仕組みも必要になるため採用しない。
- **不採用案**: アプリ側の Storybook を 1 つのカタログにする案は、Astro のページを Storybook で開けないため採用しない。
- **受け入れた制約**: 静的に描画するコンポーネントも React 依存になり、hook を使わない描画制約を守る必要がある。
- **受け入れた制約**: Astro のページ自体はカタログの画面に載らない。

## 見直す条件

- Astro と React の二重管理や Storybook での Astro 描画のコストが許容できる環境へ移行するとき。
- カタログとドキュメントサイトの構成を変え、アプリ単位でコンポーネントを管理する方針へ切り替えたいとき。

## 関連

- [デザインシステム（packages/ui）](../DesignDoc.md)
- [fukuemon.dev のデザインシステム](../DESIGN.md)
- [カタログ](../design/catalog.md)
- [配置規則と URL 規約](../../../context/codebase/placement.md#packagesui)
- [zensical-with-catalog](../../../apps/docs-site/adr/zensical-with-catalog.md)
- 出典: [BCD Design によるコンポーネントの分類](https://qiita.com/misuken/items/19f9f603ab165e228fe1)
