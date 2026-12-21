# apps/docs-site

設計の文書（PRD、Design Doc、ADR）を Zensical でビルドし、`packages/ui` の Storybook のカタログを `catalog/` に、画面仕様書の 3 ペインビューアーを `screens/` に並べる。
並べた出力を、`docs.fukuemon.dev` の Worker（`fukuemon-dev-docs`）から配信する。
画面一覧・遷移フロー・Desktop/Mobile 切替を俯瞰する `/screens/` の独立ビューアーと、Story 上で要素単位の仕様を確認できる `/catalog/` の仕様パネル（公開版は閲覧専用、手元のみ編集できる）で役割を分ける。
構成と制約は [Design Doc](DesignDoc.md) にある。

## ビルドする

```sh
pnpm --filter @fukuemon/docs-site run build
```

- このコマンドでは、Zensical、Storybook、3 ペインビューアーをビルドし、`scripts/build-docs-site.mts` で 3 つの出力を `apps/docs-site/dist/` に並べる。  
  Zensical は、`scripts/build-docs-source.mjs` が `docs/` のリンクを書き換えて `.docs-source/` に書いた写しをビルドする。
  - 写しと Zensical の出力はリポジトリのルートの `.docs-source/` と `site/` に、Storybook の出力は `packages/ui/storybook-static/` に書き出される。
  - 3 ペインビューアーは `apps/docs-site/.screens-viewer/` に出力される。これらの出力は、いずれも Git で追跡しない。
  - 3 ペインビューアーは、スキル write-screen-spec の `build-screen-spec.mts` が生成する。スキルは apm が配置するため、ビルドの前に `apm install` を実行する。
  - カタログと 3 ペインビューアーのパスのヘッダも、`apps/docs-site/public/_headers` が返す。
- ビルドは、`packages/ui/src/tokens/app.gen.css` と `app-dark.css` を、出力の同じパスにコピーする。
- 文書を手元で開くときは `pnpm --filter @fukuemon/docs-site run dev` を実行する。このプレビューでは、`catalog/` のカタログと `screens/` の 3 ペインビューアーは開けない。
  - `run dev` は、`docs/` とシンボリックリンクの先のディレクトリの変更を見て、写しを作り直す。
- 並べた出力を手元で開くときは、ビルドの後に `apps/docs-site/` で `pnpm exec wrangler dev --local` を実行する。`_headers` のヘッダも返る。
- サイトで開けないリンクがあると、Zensical は警告を出す。デプロイのビルドは警告でも終了コード 0 になるが、docs workflow は `--strict` で組んで失敗にする。手元では次のコマンドで同じ確認をする。

  ```sh
  node scripts/build-docs-source.mjs && uv run --frozen zensical build --strict
  ```

- Python は uv が用意する。`uv` のバージョンは `mise.toml` にある。

## 初めて公開する

運用者が、次の順で行う。
apply workflow の起動と `infra` environment の承認は、[infra/README.md](../../infra/README.md#ci-から-apply-する) の「CI から apply する」の手順で行う。

### 1. Worker を作る

deploy-docs workflow は、develop で check が通るたびに Worker を配信する。
Worker がまだ無いときは、deploy-docs workflow を `workflow_dispatch` で `develop` から起動する。
`workers_dev` と `preview_urls` が `false` なので、この時点では誰も開けない。

### 2. custom domain を作る

1. apply workflow を `mode=plan` で起動し、plan が `cloudflare_workers_custom_domain.docs` の追加の 1 つだけを表示することを確認する。
   ほかの差分が出たら、apply しない。
2. 確認したら、`mode=apply` で起動し直す。

### 3. 公開の範囲を確認する

1. `https://docs.fukuemon.dev` を開き、PRD、Design Doc、ADR のページと Mermaid の図が出ることを確認する。`https://docs.fukuemon.dev/catalog/` を開き、カタログの story が出ることを確認する。`https://docs.fukuemon.dev/screens/` を開き、3 ペインビューアーに画面の一覧とスナップショットが出ることを確認する。
2. `curl -sI https://fukuemon-dev-docs.<アカウントの workers.dev のサブドメイン>.workers.dev` を実行し、ドキュメントサイトの HTML が返らないことを確認する。返るステータスコードは未確認である。
3. バージョンごとの URL（`https://<バージョンの ID の先頭 8 文字>-fukuemon-dev-docs.<サブドメイン>.workers.dev`）にも、`curl -sI` を実行する。バージョンの ID は `wrangler deployments list` で出る。

- `docs.fukuemon.dev` は認証なしで公開するため、deploy-docs workflow では `scripts/check-docs-site-protection.mts` を実行しない。Access による保護を掛けるときは、次のコマンドで保護を確認する。

  ```sh
  node scripts/check-docs-site-protection.mts <サイトの URL> <保護した中身にだけある文字列> <認証の画面のホスト>
  ```

- ADR: [ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する](adr/zensical-with-catalog.md)
