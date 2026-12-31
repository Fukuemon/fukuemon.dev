# 記事の関係を contentId から contentId への片方向の辺として持ち、Astro の reference() を使わない

## 決定

- 記事の frontmatter の `related` には相手記事の `contentId` のみを配列で書き、Astro の `reference()` を使わない。
- 著者は片方向の関係だけを記述し、逆向きの辺は `buildContentGraph` が自動で導出して両方の記事へ反映する。
- 解決できない `contentId` の参照と、両方向に手動で書かれた重複記述は、警告にとどめずビルドエラーとして失敗させる。

## 理由（Why）

- 両方向を手動で書くと片側の書き忘れや消し忘れが検知されず、1 名で運営するサイトでは関係の不整合を防げない。
- `reference()` は `astro:content` の API であり、参照先の collection 名に結合するため、Astro 非依存の決定および別データソースへの移行と両立しない。
- 静的ビルドで解決できない参照を見逃すと関連欄が空のまま公開されるため、ビルド時にエラーで止める必要がある。

## 捨てた案とトレードオフ

- **不採用案**: Astro の `reference()` を採用する案は、ビルド時の参照検証を自前で書かずに済む一方、`@fukuemon/content-model` が Astro に依存するため採用しない。
- **不採用案**: 両方向の関係を手動で書く案は、導出処理が不要になる一方、片側の修正漏れで不整合が起きやすいため採用しない。
- **受け入れた制約**: `reference()` が担う存在検証を `buildContentGraph` に自前で持ち、記事を読み込む経路ごとに必ずグラフ構築を通す必要がある。

## 見直す条件

- `@fukuemon/content-model` を廃止して Astro の機能へ完全に寄せるか、外部の CMS にリレーションを委ねるとき。

## 関連

- [Content Model](../DesignDoc.md)
- [コンテンツ](../../../context/domain/content.md)
- [astro-independence](astro-independence.md)
- [content-id](content-id.md)
- [single-content-type](../../../docs/adr/single-content-type.md)
