# `content/figures/` の図に入る第三者のアイコンと書体を、MIT License の対象から外す

## 決定

- `apps/web/src/content/figures/` の図に含まれる第三者のアイコンと、Excalidraw のフォント（Excalifont と Xiaolai）を、リポジトリの MIT License の対象から外す。
- 対象から外すことは `LICENSE` か README に書く。
- 図のファイルを置くディレクトリは `apps/web/src/content/figures/` だけにし、アイコンの利用条件の原文は運営者が確認する。

## 理由（Why）

- リポジトリは公開されており、コードと記事の本文を MIT License で公開しているため、何も書かずに置くとアイコンが MIT License の対象に見える。
- Excalidraw が書き出す SVG には、OFL-1.1 のフォントの一部が含まれる。
- 図を置くディレクトリを 1 つにすると、MIT License の対象から外す記述が 1 つのパスで済む。

## 捨てた案とトレードオフ

- **不採用案**: 第三者のアイコンが含まれた図を何も書かずに置く案は、アイコンが MIT License の対象に見えるため採用しない。
- **不採用案**: クラウドのアイコンを使う図を記事に埋め込まない案は、構成図を記事で表示できないため採用しない。
- **受け入れた制約**: 運営者がアイコンの利用条件を確認するまで、アイコンが含まれた図を公開リポジトリに置けるかが決まらない。

## 見直す条件

- アイコンの利用条件を確認した結果、公開リポジトリに置けないと分かったときは、アイコンが含まれた図の扱いを決め直す。
- 図を置くディレクトリを増やすときは、MIT License の対象から外す記述の範囲を決め直す。

## 関連

- [キャンバスの Design Doc](../design/features/canvas/DesignDoc.md)
- [LICENSE](../../LICENSE)
- [canvas-tools](canvas-tools.md)
- [canvas-figures-in-articles](canvas-figures-in-articles.md)
- 出典: [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/)
- 出典: [Excalifont](https://plus.excalidraw.com/excalifont)
