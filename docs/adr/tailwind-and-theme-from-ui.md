# Tailwind CSS v4 でスタイルを書き、サイトの共通の CSS で preflight を読み、トークンを packages/ui のテーマ変数から使う

## 決定

- スタイルは Tailwind CSS v4 の utility で書く。
- `apps/web` の共通の CSS は `@import "tailwindcss"` で preflight を読み、`packages/ui` の `theme.css` をそのまま読んで、`@theme static` を書かない。

## 理由（Why）

- utility と手書きの CSS を併用すると、従う規約がファイルごとに変わるので、スタイルの書き方を 1 つにそろえる。
- カタログは `packages/ui` のコンポーネントを preflight の上で描くので、サイトも preflight を読むと、同じコンポーネントが同じ見た目になる。
- トークンの値は `primitive.css` と `semantic.css` の `:root` に素のカスタムプロパティとして出るので、`@theme static` を書かなくても変数が出力される。

## 捨てた案とトレードオフ

- **不採用案:** Tailwind CSS を採らずに素の CSS で書く案は、標準的でない基盤を自前で保ち続け、新しく触る人が最初に読むものが増えるので採らない。
- **不採用案:** トークンだけを `@theme` に集め、コンポーネントの CSS を残す案は、utility と手書きの CSS を併用することになるので採らない。
- **不採用案:** preflight を読まずに `@theme static` を使う案は、カタログと違う初期化の上でコンポーネントを描くことになるので採らない。
- **受け入れた制約:** markup の class の文字列が長くなり、Tailwind CSS のバージョンに追随する手間が残る。
- **受け入れた制約:** 記事の本文の段落、見出し、箇条書き、表の見た目は、preflight の上で自前で書く。

## 見直す条件

- カタログが preflight を読まなくなったときは、サイトで preflight を読む判断を決め直す。
- トークンの値を `:root` の素のカスタムプロパティとして出さなくなったときは、`@theme static` を書かない判断を決め直す。

## 関連

- [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md)
- [サイト（apps/web）の Design Doc](../../apps/web/DesignDoc.md)
- [スタイリングの規約](../../context/conventions/styling.md)
- [packages/ui/src/tokens/theme.css](../../packages/ui/src/tokens/theme.css)
- [packages/ui/.storybook/preview.css](../../packages/ui/.storybook/preview.css)
