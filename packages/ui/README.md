# @fukuemon/ui

fukuemon.dev のデザインシステム。
プリミティブトークン、セマンティックトークンと、Base と Case の React のコンポーネントを持つ。
Storybook をカタログにして、https://docs.fukuemon.dev/catalog/ で公開する。

## Running

Storybook は、リポジトリのルートで次を実行して、`http://localhost:6106` を開く。

```sh
pnpm --filter @fukuemon/ui storybook
```

起動の前に、`screens-panel` の script が画面仕様書から仕様パネルの `panel.json` と画像を `packages/ui/.screens-panel/` に書く。
生成のスクリプトは apm の配置先にあるので、先に `apm install --frozen` を実行しておく。

### 仕様パネル

画面の Story では、アドオンの「画面仕様」のパネルに、構成番号を付けた構成要素の一覧、番号を重ねた撮影画像、選んだ構成要素の詳細を同時に出す。
Story の `parameters.screens` の `screenId` と `stateId` が、`docs/screens/` の画面仕様書の `id` と状態に当たる。

要素は一覧の行、画像の番号、画像の上の要素、「Story から選ぶ」の後に押した Story の要素のどれでも選べる。
帯で状態、画像の viewport、画像の大きさを切り替える。
一覧は名前、文、要素 ID、種別で絞り込める。
移る先の画面の名前を押すと、パネルだけがその画面の仕様を出す。

パネルの色は `packages/ui/.storybook/screens-panel-colors.mts` が `packages/ui/src/tokens/` の 3 つの JSON から作る。
明暗は Storybook の theme（OS の設定）に従い、ツールバーの「ライト / ダーク」には従わない。

`storybook` は `--panel local` で書くので、振る舞いの文を編集し、画面仕様書の Markdown に保存できる。
`build-storybook` は `--panel shared` で書くので、公開するカタログの仕様パネルは閲覧だけにする。
詳しい使い方と編集の手順は、スキル write-screen-spec の `references/spec-panel.md` にある。

## Tests and Checks

トークンとコンポーネントを直したら、リポジトリのルートで次を実行する。
どれも `pnpm run check` に入っており、CI も実行する。

```sh
pnpm run check:contrast
pnpm run check:raw-values
pnpm run check:css-modules
pnpm run check:tokens
pnpm run lint
pnpm run test:ui
```

- `check:contrast` は、セマンティックトークンの組のコントラスト比を、ライト、OS の設定のダーク、Storybook のダークの 3 つの条件で確認する。
- `check:raw-values` は、`packages/ui/src` に色の値とプリミティブトークンの名前がないかを確認する。
- `check:css-modules` は、`*.module.css` に、`packages/ui/DESIGN.md` の原則に反する書き方（14px より小さい文字、段にない余白など）がないかを確認する。
- `check:tokens` は、生成物がトークンと一致するかを確認する。生成物は [Code Generation](#code-generation) にある。
- `lint` は、`packages/ui/src` の型と Oxlint の規則の違反をエラーにする。

## Code Generation

トークンを直したら、リポジトリのルートで次を実行して生成物を作り直し、同じコミットに入れる。

```sh
pnpm run build:tokens
```

- `packages/ui/src/tokens/app.gen.css`: トークンの CSS。静的なファイルも読む。`agent-harness.json` の `design_system.tokens_css`
- `packages/ui/src/tokens/code-theme.gen.json`: テーマごとに色の値まで解決したコードの色。Expressive Code、エディタ、端末のテーマの元

プリミティブトークンの値は fukuemon.dev が決める。
値を足すときは、`packages/ui/src/tokens/base.tokens.json` の規則の名前で足す。
`pnpm run build:tokens-css` で CSS を作り直し、`pnpm run check:contrast` で組み合わせを確認する。

- ADR: [トークンを DTCG の JSON で 2 層に持ち、Style Dictionary で CSS を生成して stylelint と check-raw-values で原則を止める](adr/tokens-of-fukuemon-dev.md)

## Deployment

カタログは、ドキュメントサイトの `catalog/` に並べて配信する。カタログだけを配信する手順は無い。
ビルドと配信の手順は [apps/docs-site/README.md](../../apps/docs-site/README.md) に、配信する条件は [context/operations/deploy.md](../../context/operations/deploy.md#deployment-conditions) にある。

## Documentation

- [DESIGN.md](DESIGN.md): 画面とコンポーネントのコードを書く前に読む規則。トークン、コンポーネント、カタログの規則は [design/](design/) の 3 つの文書にある
- [DesignDoc.md](DesignDoc.md): トークンの層とテーマ、コンポーネントの範囲、カタログの構成
- ADR: [packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする](adr/components-and-catalog.md)
