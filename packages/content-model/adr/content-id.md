# 記事の安定した識別子を contentId として持ち、Astro の id と分ける

## 決定

- 各記事の frontmatter に、発行後は変更しない識別子 `contentId` を持たせ、URL のパスを決める Astro の `id` と分離する。
- `contentId` には日付や連番を含めず、全記事をまたぐ一意性を `buildContentGraph` がビルド時に検証して重複があれば失敗させる。

## 理由（Why）

- Astro 6 では `id` をファイルパスから導出するため、ファイル改名やシリーズ移動に伴う URL 変更に耐える安定した識別子を別に持つ必要がある。
- 将来 Markdown 以外のデータソースへ移行する際も、ファイルパスに依存しない主キーとして `contentId` をそのまま引き継げる。

## 捨てた案とトレードオフ

- **不採用案:** Astro の `id` やファイルパスをそのまま識別子にする案は、タイトルやシリーズ変更でファイルを改名するたびに全ての関連参照が切れるため採らない。
- **受け入れた制約:** frontmatter に `contentId` の記述が増え、著者は公開後の変更禁止と一意性チェックの規約を守る必要がある。

## 見直す条件

- 記事の識別や関連参照の主キーをファイルパスや外部 DB の自動採番へ切り替えるときに見直す。

## 関連

- [Content Model](../DesignDoc.md)
- [コンテンツ](../../../context/domain/content.md)
- [astro-independence](astro-independence.md)
- [related-as-one-way-edges](related-as-one-way-edges.md)
- 出典: [Astro 6.0](https://astro.build/blog/astro-6/)
