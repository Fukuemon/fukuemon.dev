# @fukuemon/ui

fukuemon.dev のデザインシステム。  
プリミティブトークン、セマンティックトークン、Base と Case の React コンポーネントを持つ。  
Storybook をカタログにして、https://docs.fukuemon.dev/catalog/ で公開する。

- ADR: [packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする](adr/components-and-catalog.md)

## Running

Storybook の起動前に `screens-panel` スクリプトが画面仕様書から仕様パネル用の `panel.json` と画像を `packages/ui/.screens-panel/` に書き出す。  
生成スクリプトは apm の配置先にあるため、先に `apm install --frozen` を実行しておく。

Storybook はリポジトリのルートで次を実行し、`http://localhost:6106` を開く。

```sh
pnpm --filter @fukuemon/ui storybook
```

### 仕様パネル

画面の Story では、アドオンの「画面仕様」パネルに次を同時に表示する。

- 構成番号を付けた構成要素の一覧
- 番号を重ねた撮影画像
- 選択した構成要素の詳細

Story の `parameters.screens` にある `screenId` と `stateId` が、`docs/screens/` の画面仕様書の `id` と状態に対応する。

要素は次のどれでも選択できる。

- 一覧の行
- 画像の番号
- 画像上の要素
- 「Story から選ぶ」の後に押した Story の要素

パネル内のバーで状態、画像の viewport、画像の大きさを切り替える。  
一覧は名前、文、要素 ID、種別で絞り込める。  
遷移先の画面名を押すと、パネルだけがその画面の仕様を表示する。

パネルの色は `packages/ui/.storybook/screens-panel-colors.mts` が `packages/ui/src/tokens/` の 3 つの JSON から生成する。  
明暗は Storybook の theme（OS の設定）に従い、ツールバーの「ライト / ダーク」には従わない。

`storybook` は `--panel local` で書き出すため、振る舞いの文を編集し、画面仕様書の Markdown に保存できる。  
`build-storybook` は `--panel shared` で書き出すため、公開するカタログの仕様パネルは閲覧のみとする。  
詳しい使い方と編集の手順は、スキル write-screen-spec の `references/spec-panel.md` にある。

## Code Generation

トークンを変更したら、リポジトリのルートで CSS は `pnpm run build:tokens-css`、JSON は `pnpm run build:tokens` を実行して生成物を作り直し、同じコミットに含める。

```sh
pnpm run build:tokens-css
pnpm run build:tokens
```

- `packages/ui/src/tokens/app.gen.css`: トークンの CSS。静的なファイルも読む。`agent-harness.json` の `design_system.tokens_css`
- `packages/ui/src/tokens/code-theme.gen.json`: テーマごとに色の値まで解決したコード配色定義。Expressive Code、エディタ、ターミナルの各テーマの生成元

プリミティブトークンの値は fukuemon.dev が決める。  
値を追加するときは、`packages/ui/src/tokens/base.tokens.json` の規則の名前で追加する。  
`pnpm run build:tokens-css` で CSS を作り直し、`pnpm run check:contrast` で組み合わせを確認する。

- ADR: [トークンを DTCG の JSON で 2 層に持ち、Style Dictionary で CSS を生成して stylelint と check-raw-values で原則を止める](adr/tokens-of-fukuemon-dev.md)

## Tests and Checks

トークンとコンポーネントを変更したら、リポジトリのルートで次を実行する。  
どれも `pnpm run check` に含まれており、CI も実行する。

```sh
pnpm run check:contrast
pnpm run check:raw-values
pnpm run check:css-modules
pnpm run check:tokens
pnpm run lint
pnpm run test:ui
```

- `check:contrast` はライト・OS 設定のダーク・Storybook のダークの 3 条件で、セマンティックトークンの組のコントラスト比を確認する。
- `check:raw-values` は `packages/ui/src` に色の値とプリミティブトークン名がないかを確認する。
- `check:css-modules` は `*.module.css` に `packages/ui/DESIGN.md` の原則に反する書き方（14px より小さい文字、段にない余白など）がないかを確認する。
- `check:tokens` は生成物がトークンと一致するかを確認する。生成物は [Code Generation](#code-generation) にある。
- `lint` は `packages/ui/src` の Oxlint の規則違反をエラーにする。型の検査は `pnpm run typecheck` が行う。

## Deployment

カタログはドキュメントサイトの `catalog/` に並べて配信する。  
カタログだけを配信する手順は無い。  
ビルドと配信の手順は [apps/docs-site/README.md](../../apps/docs-site/README.md) に、配信する条件は [context/operations/deploy.md](../../context/operations/deploy.md#deployment-conditions) にある。

## Documentation

- [DESIGN.md](DESIGN.md): 画面とコンポーネントのコードを書く前に読む規則。トークン、コンポーネント、カタログの規則は [design/](design/) の 3 つの文書にある
- [DesignDoc.md](DesignDoc.md): トークンの層とテーマ、コンポーネントの範囲、カタログの構成
