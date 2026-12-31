# データソースの切り替え点を content.config.ts の loader の 1 か所にし、ページから astro:content を直接読まない

## 決定

- データソースを差し替える場所は `src/content.config.ts` の loader の 1 か所にする。
- ページ、コンポーネント、レイアウトは `astro:content` を直接 import せず、`infrastructure/` の公開関数を通して正規化されたデータを取得する。

## 理由（Why）

- 記事の取得元をローカルの Markdown から別のデータソースへ差し替えるときに、変更範囲を loader と正規化の層だけに閉じ込められる。
- ページやコンポーネントが Astro のコレクションの型に依存せず、描画の仕組みを変えやすくなる。
- Oxlint の `no-restricted-imports` によって `astro:content` への直接の依存を機械的に止められる。

## 捨てた案とトレードオフ

- **不採用案**: ページやコンポーネントから `astro:content` の `getCollection` などを直接呼ぶ案は、データソースや描画の仕組みを変えるたびに全画面のコードを修正することになるため採用しない。
- **受け入れた制約**: ページで新しい属性が必要になるたびに、`infrastructure/` の公開関数と正規化の型へ項目を追加する手間がかかる。

## 見直す条件

- Astro のデータ取得層を廃止して、サイト全体の構成を別のフレームワークへ全面的に移行するとき。

## 関連

- [サイト（apps/web）](../DesignDoc.md)
- [fukuemon.dev Design Doc](../../../docs/design/DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [Content Model](../../../packages/content-model/DesignDoc.md)
- [astro-independence](../../../packages/content-model/adr/astro-independence.md)
