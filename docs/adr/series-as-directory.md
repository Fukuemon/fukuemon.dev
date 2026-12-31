# シリーズを、記事の原稿のディレクトリで表す

## 決定

- `articles/<series>/` のディレクトリを 1 つのシリーズとし、ディレクトリは 1 階層までにする。
- シリーズのタイトルと説明は `index.md` に書き、読む順は記事の frontmatter の `order` に書く。
- シリーズに入れない記事は `articles/` の直下に置く。

## 理由（Why）

- 運営者が記事を 1 本追加するときに編集するファイルを、その Markdown の 1 ファイルに保つ。

## 捨てた案とトレードオフ

- **不採用案**: シリーズごとのファイルに記事を読む順で並べて書く案は、記事を追加するたびに 2 つのファイルを変更することになるため採用しない。
- **受け入れた制約**: シリーズの途中に記事を挿入すると、後ろの記事の `order` を修正することがある。
- **受け入れた制約**: 新しいシリーズを作るときは `index.md` を追加する。

## 見直す条件

- シリーズを 2 階層以上に入れ子にすることになったとき。

## 関連

- [Content Model](../../packages/content-model/DesignDoc.md)
- [コンテンツ](../../context/domain/content.md)
- [記事と .astro の規約](../../context/conventions/articles.md)
- [single-content-type](single-content-type.md)
