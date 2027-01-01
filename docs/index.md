# fukuemon.dev の設計の文書

fukuemon.dev の PRD、Design Doc、ADR、説明文書と、コンポーネントのカタログを読むサイトである。  
文書の原本は、リポジトリの `docs/` と、`docs/design/`・`docs/adr/` のシンボリックリンクが指す Design Doc・デザインシステムの文書・単位の ADR にある。

- [PRD](PRD.md): サイトが誰に何を提供するか
- [Design Doc](design/DesignDoc.md): サイトの全体像と、モジュールの責務と依存
- [インフラの構成](guide/infrastructure.md): どこで何が動くかと、誰が何を作るか
- [プレイグラウンドの仕組み](guide/playground.md): ブラウザ内で unkernel と PGlite がコードを動かす仕組みと、画面に並べるペイン
- [デザインシステム](design/packages/ui-design/DESIGN.md): 画面とコンポーネントのコードを書く前に読む規則
- [カタログ](https://docs.fukuemon.dev/catalog/): `packages/ui` の Storybook。コンポーネントとトークンをテーマごとに表示して確認する
- [ADR](adr/index.md): 決めたことと理由の一覧
