# ADR-0024: Tailwind CSS v4 でスタイルを書き、サイトの共通の CSS で preflight を読み、トークンを packages/ui のテーマ変数から使う

スタイルは Tailwind CSS v4 の utility で書き、`apps/web` の共通の CSS は preflight と `packages/ui` の `theme.css` を読み、`@theme static` を書かない。  
スタイルの書き方を 1 つにそろえ、サイトとカタログで `packages/ui` のコンポーネントを同じ見た目にするためである。  
トークンは `:root` に素のカスタムプロパティとして出るので、`@theme static` は要らない。
