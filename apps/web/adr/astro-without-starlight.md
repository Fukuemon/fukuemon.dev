# Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う

## 決定

- `apps/web` は Starlight を使わず、Astro のページとコンテンツコレクションで画面を自前で組む。
- Markdown の描画は Astro と remark/rehype のプラグインで行い、コードブロックの見た目は `astro-expressive-code` に任せる。

## 理由（Why）

- Starlight はサイト全体のページツリーを前提にしており、`template: 'splash'` を指定すると目次も同時に消えるため、サイドバーだけを外して目次を自前で配置する標準の方法がない。
- 自前でレイアウトを組むと、デザインシステムのトークンと CSS 規則をそのまま全ての画面に適用できる。
- `astro-expressive-code` を単独で導入すると、コードブロックの枠、コピーボタン、行の強調を自前で書かずに済む。

## 捨てた案とトレードオフ

- **不採用案**: Starlight を導入して Component Override で画面案へ合わせる案は、多数のレイアウト部品を上書きし、デフォルト CSS を広範に打ち消しながらアップグレードに追従し続けることになるため採用しない。
- **不採用案**: Starlight のデフォルトの見た目のまま使う案は、決定したデザインシステムと画面構成に合わせられないため採用しない。
- **受け入れた制約**: ページのレイアウト、目次、前後の記事への移動、`<head>` のメタデータ出力を自前で書いて保守する。

## 見直す条件

- Starlight がサイドバーや目次の配置をレイアウトの制約なしに差し替えられるようになり、自前レイアウトの保守負荷が上回ったとき。

## 関連

- [サイト（apps/web）](../DesignDoc.md)
- [スタイリングの規約](../../../context/conventions/styling.md)
- [article-urls](article-urls.md)
- 出典: [Expressive Code](https://expressive-code.com/)
