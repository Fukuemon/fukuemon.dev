# ADR-0001: packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする

ドメインを持たない Base と Case のコンポーネントを `@fukuemon/ui` に置き、`packages/ui` の Storybook をカタログにする。  
コンポーネントは React だけで書き、Astro のページには `client:*` を付けずに静的な HTML として置く。  
同じものを Astro と React で 2 度書かずに済むためである。
