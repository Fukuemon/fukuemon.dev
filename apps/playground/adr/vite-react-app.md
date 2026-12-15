# プレイグラウンドを Vite の React のアプリにする

## 決定

- `apps/playground` は、Astro のページに island を置く形にせず、Vite の React のアプリにする。
- ツールのページごとに 1 つの HTML のエントリーポイントを置き、ページ全体を 1 つの React のツリーで組む。

## 理由（Why）

- 1 つのページが 1 つの React のツリーになり、ペインの間の状態を props と Context でそのまま渡せる。
- `packages/ui` の Storybook と同じ Vite の設定と plugin でビルドできる。

## 捨てた案とトレードオフ

- **不採用案:** Astro のページにツールごとの island を置く案は、画面の全体が island なので JavaScript を配らない利点が無く、island に渡す値も直列化できるものに限られるので採らない。
- **不採用案:** Astro のページにペインごとの island を置く案は、ペインの間の状態を Context で渡せず、共有の store が別に要るので採らない。
- **受け入れた制約:** ビルドの仕組みが `apps/web` の Astro と `apps/playground` の Vite の 2 つに分かれ、HTML の `head` を自分で書く。

## 見直す条件

- プレイグラウンドの中に、JavaScript なしで読める静的なページを置くことになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [fukuemon.dev Design Doc](../../../docs/design/DesignDoc.md)
- [code-screen-and-runtimes](code-screen-and-runtimes.md)
- [screen-state-with-context](screen-state-with-context.md)
- [playground-as-one-app](../../../docs/adr/playground-as-one-app.md)
