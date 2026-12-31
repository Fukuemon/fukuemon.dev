# @fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする

## 決定

- 記事とシリーズの schema、`ContentRef` 型、シリーズ検証、相互参照グラフの構築は、`zod` だけに依存する純粋な関数として `@fukuemon/content-model` に置く。
- `astro:content` から取得したエントリの変換は `apps/web/src/infrastructure/` に閉じ込め、`@fukuemon/content-model` にはプレーンなデータだけを渡す。
- `apps/web` の `pages/`、`layouts/`、`features/`、`components/` から `astro:content` を直接 import することを Oxlint で禁止する。

## 理由（Why）

- Astro を起動せずに Vitest で単体テストを実行でき、関係グラフの分岐テストなどを高速に実行できる。
- データソースを Markdown から別形式へ移行しても、`content.config.ts` の loader だけを差し替えて使い続けられる。
- Astro のメジャーアップデートや描画レイヤの切り替え時に、変更範囲を `apps/web/src/infrastructure/` に限定できる。

## 捨てた案とトレードオフ

- **不採用案**: `apps/web` の内部へ `astro:content` に依存したまま置く案は、単体テストに Astro の起動が必要になり、データソースの切り替えも難しくなるため採用しない。
- **受け入れた制約**: `apps/web` 側に正規化のアダプタ層が必要になり、ページ側で `astro:content` の新しい項目を使うたびに関数を追加する手間が生じる。

## 見直す条件

- サイト全体の描画基盤やデータソースの配置先が変わり、`@fukuemon/content-model` を他から切り離す前提が消えたとき。

## 関連

- [Content Model](../DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md#dependency-rules)
- [テスト](../../../context/testing.md)
- [content-id](content-id.md)
- [related-as-one-way-edges](related-as-one-way-edges.md)
