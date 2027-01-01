# apps/docs-site

設計の文書（PRD、Design Doc、ADR）を Zensical でビルドし、`packages/ui` の Storybook のカタログを `catalog/` に、画面仕様書の 3 ペインビューアーを `screens/` に並べる。  
並べた出力を `docs.fukuemon.dev` の Worker（`fukuemon-dev-docs`）から配信する。  
画面一覧・遷移フロー・Desktop/Mobile 切り替えを俯瞰する `/screens/` の独立ビューアーと、Story 上で要素単位の仕様を確認できる `/catalog/` の仕様パネルで役割を分ける。  
`/catalog/` の仕様パネルは公開版では閲覧専用で、ローカル環境のみ編集できる。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## ビルドする

3 ペインビューアーはスキル write-screen-spec の `build-screen-spec.mts` が生成する。  
スキルは apm が配置するため、ビルドの前に `apm install` を実行する。  
Python は uv が用意する。  
`uv` のバージョンは `mise.toml` にある。

```sh
pnpm --filter @fukuemon/docs-site run build
```

このコマンドは Zensical、Storybook、3 ペインビューアーをビルドし、`scripts/build-docs-site.mts` で 3 つの出力を `apps/docs-site/dist/` に並べる。  
Zensical は、`scripts/build-docs-source.mjs` が `docs/` のリンクを書き換えて `.docs-source/` に出力したコピーをビルドする。  
また、ビルドは `packages/ui/src/tokens/app.gen.css` と `app-dark.css` を出力の同じパスにコピーする。  
ビルドは `apps/docs-site/public/_headers` と `apps/docs-site/public/_redirects` を `apps/docs-site/dist/` にコピーする。  
カタログと 3 ペインビューアーのパスのヘッダも `apps/docs-site/public/_headers` が返す。

次の出力はいずれも Git で追跡しない。

- コピーと Zensical の出力: リポジトリのルートの `.docs-source/` と `site/`
- Storybook の出力: `packages/ui/storybook-static/`
- 3 ペインビューアーの出力: `apps/docs-site/.screens-viewer/`

### ローカルでの確認

文書をローカル環境で開くときは `pnpm --filter @fukuemon/docs-site run dev` を実行する。  
このプレビューでは、`catalog/` のカタログと `screens/` の 3 ペインビューアーは開けない。  
`run dev` は `docs/` とシンボリックリンク先のディレクトリの変更を監視し、コピーを作り直す。

並べた出力をローカル環境で開くときは、ビルドの後に `apps/docs-site/` で `pnpm exec wrangler dev --local` を実行する。  
`_headers` のヘッダも返る。

サイトで開けないリンクがあると Zensical は警告を出す。  
デプロイ用のビルドは警告でも終了コード 0 になるが、docs workflow は `--strict` でビルドして失敗にする。  
ローカル環境では次のコマンドで同じ確認をする。

```sh
node scripts/build-docs-source.mjs && uv run --frozen zensical build --strict
```

## 初めて公開する

運用者が次の順で行う。  
apply workflow の起動と `infra` environment の承認は、[infra/README.md](../../infra/README.md#ci-から-apply-する) の「CI から apply する」の手順で行う。

### 1. Worker を作成する

deploy-docs workflow は、`develop` で check が通ると `dev` の Worker を、`main` で check が通ると `prod` の Worker を配信する。  
Worker がまだ無いときは、deploy-docs workflow を `workflow_dispatch` で、`dev` は `develop` から、`prod` は `main` から起動する。  
`workers_dev` と `preview_urls` が `false` のため、この時点では誰も開けない。

### 2. custom domain を作成する

何も無い状態から基盤を作るときは、次の手順を行わない。  
[infra/README.md](../../infra/README.md#初めて基盤を作る) の手順 3 で、ほかの custom domain と一緒に作ってから、「3. 公開の範囲を確認する」へ進む。

構築済みの環境にドキュメントサイトの custom domain だけを足すときは、次の順で行う。

1. apply workflow を `mode=plan` で起動し、plan が `cloudflare_workers_custom_domain.docs` の追加の 1 つだけを表示することを確認する。
   ほかの差分が出たら apply しない。
2. 確認したら、`mode=apply` で起動し直す。

### 3. 公開の範囲を確認する

1. 次の URL を開き、表示を確認する。
   - `https://docs.fukuemon.dev`: PRD、Design Doc、ADR のページと Mermaid の図が表示されること
   - `https://docs.fukuemon.dev/catalog/`: カタログの story が表示されること
   - `https://docs.fukuemon.dev/screens/`: 3 ペインビューアーに画面の一覧とスナップショットが表示されること
2. `curl -sI https://fukuemon-dev-docs.<アカウントの workers.dev のサブドメイン>.workers.dev` を実行し、ドキュメントサイトの HTML が返らないことを確認する。返るステータスコードは未確認である。
3. バージョンごとの URL（`https://<バージョンの ID の先頭 8 文字>-fukuemon-dev-docs.<サブドメイン>.workers.dev`）にも `curl -sI` を実行する。バージョン ID は `wrangler deployments list` で確認できる。

`docs.fukuemon.dev` は認証なしで公開するため、deploy-docs workflow では `scripts/check-docs-site-protection.mts` を実行しない。  
Access による保護を掛けるときは、次のコマンドで保護を確認する。

```sh
node scripts/check-docs-site-protection.mts <サイトの URL> <保護した中身にだけある文字列> <認証の画面のホスト>
```

- ADR: [zensical-with-catalog](adr/zensical-with-catalog.md)
