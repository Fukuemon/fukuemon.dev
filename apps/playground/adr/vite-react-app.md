# プレイグラウンドを Vite の React のアプリにする

## 決定

- `apps/playground` は Astro ページに island を置く構成にせず、Vite の React アプリにする。
- ツールのページごとに 1 つの HTML エントリーポイントを置き、ページ全体を 1 つの React ツリーで構成する。

## 理由（Why）

- 1 つのページが 1 つの React ツリーになり、ペイン間の状態を props と Context でそのまま渡せる。
- `packages/ui` の Storybook と同じ Vite の設定とプラグインでビルドできる。

## 捨てた案とトレードオフ

- **不採用案**: Astro ページにツールごとの island を置く案は、画面全体が island になって JavaScript を配信しない利点がないうえ、island に渡す値もシリアライズできるものに限られるため採用しない。
- **不採用案**: Astro ページにペインごとの island を置く案は、ペイン間の状態を Context で渡せず、共有の store が別途必要になるため採用しない。
- **受け入れた制約**: ビルドの仕組みが `apps/web` の Astro と `apps/playground` の Vite の 2 つに分かれ、HTML の `head` を自分で書く。

## 見直す条件

- プレイグラウンドの中に、JavaScript なしで読める静的なページを置くことになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [fukuemon.dev Design Doc](../../../docs/design/DesignDoc.md)
- [code-screen-and-runtimes](code-screen-and-runtimes.md)
- [screen-state-with-context](screen-state-with-context.md)
- [playground-as-one-app](../../../docs/adr/playground-as-one-app.md)
