# #459 の受け入れ検証

要求 [#459](https://github.com/Fukuemon/fukuemon.dev/issues/459) の受け入れ条件を確認する検証の設計とシナリオを持つ。
検証の Issue は [#481](https://github.com/Fukuemon/fukuemon.dev/issues/481) である。
コマンドで確認する観点と、録画で確認するシナリオに分ける。

## 対象範囲

対象は、#459 の子の Issue の pull request が入れた次の振る舞いとする。

- 画面仕様書を `screens-v0.4.1` の 1 画面 1 ファイルで書き、旧モックの資産を持たない。
- 仕様書、本番のコード、E2E の `data-testid` を `<画面 ID>-<領域>-<役割>` にそろえる。
- `apps/web` の 7 画面の画像と座標を `docs/screens/_snapshots/` に置き、CI で区画との一致を点検する。
- ドキュメントサイトの「画面仕様書」タブを 1 つにし、サイドバーで画面とダイアログを分ける。
- ドキュメントサイトの `/screens/` で 3 ペインビューアーを配信する。
- Storybook の「画面仕様」パネルは、公開のビルドでは閲覧だけを許し、手元の `storybook dev` では振る舞いの文の編集欄も出す。

次の項目は対象外とする。

| 項目                                              | 理由                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `playground-code` と 5 ダイアログの 30 状態の画像 | #459 の範囲外で、[#514](https://github.com/Fukuemon/fukuemon.dev/issues/514) で撮る |
| 画面の見た目と業務の仕様                          | #459 の範囲外                                                                       |
| 既存の Story の描画の回帰                         | Storybook の story のテストが CI で全 Story を描く                                  |
| `/screens/` のホットスポットの座標の精度          | 録画では判定できない                                                                |
| 実画面の要素と要素 ID の対応                      | 引数なしの `check:screens` と、スナップショットの撮影の `TARGETS` が確認する        |

## 判断

- 記事の一覧の「空表示」（`empty`）と記事の詳細の「単発記事」（`standalone`）は「未撮影」のまま受け入れる。
  - 公開の原稿はどれもシリーズに属する公開済みの記事なので、記事が 0 本の一覧も、シリーズに属さない記事も、今の原稿からは作られない。
  - `docs/screens/rules.md` は、PNG の無い状態と幅に「未撮影」と書くと定めており、点検は通る。
- 受け入れ条件の「全画面」は、#459 の「`apps/web` 全画面」の範囲で確認する。
- `docs.fukuemon.dev` は認証なしで公開する仕様なので、保護の点検（`check-docs-site-protection.mts`）は流さない。代わりに `check:closed-urls` と配信のヘッダで、workers.dev の URL が閉じていて全てのパスに `noindex` があることを確認する。

## 観点

| 観点  | 受け入れ条件 | EARS の要件                                                                                                                                                  | 確認の方法 |
| ----- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| `V1`  | `AC1`        | `docs/screens/` と設定を検索したとき、旧資産と旧設定は 0 件になる                                                                                            | コマンド   |
| `V2`  | `AC1`        | 規約とテンプレートを配布元と比べたとき、差分は無い                                                                                                           | コマンド   |
| `V3`  | `AC2`        | 引数なしで点検したとき、`check-screens.mts` は 13 件を検査して終了コード 0 で終わる                                                                          | コマンド   |
| `V4`  | `AC2`、`AC7` | Design Doc を検索したとき、「保存の操作」は 0 件になる                                                                                                       | コマンド   |
| `V5`  | `AC3`        | testid を集めたとき、種別の語を含む ID と画面 ID の接頭辞の無い ID は 0 件になる                                                                             | コマンド   |
| `V7`  | `AC4`        | 区画とスナップショットを照らしたとき、差分は無く、CI の Docs は success になる                                                                               | コマンド   |
| `V8`  | `AC4`        | `apps/web` の 7 件の画面仕様書で状態のタブを順に開いたとき、「未撮影」は記事の一覧の「空表示」と記事の詳細の「単発記事」だけにある                           | `S2`       |
| `V9`  | `AC5`        | 画面仕様書の規約のページでサイドバーの「ダイアログ」を開いたとき、「画面仕様書」のタブは 1 つで、ダイアログは 1 段深い階層に並び、`_template` のページは無い | `S1`       |
| `V10` | `AC5`        | サイドバーの「ビューアー」から画面とホットスポットを押したとき、3 つのペインが連動する                                                                       | `S3`       |
| `V11` | `AC5`        | ビューアーで状態、幅、ダイアログを切り替えたとき、中央の画像は選んだものに替わる                                                                             | `S4`       |
| `V12` | `AC5`        | 組み立てた出力を点検したとき、`check:closed-urls` は終了コード 0 で終わり、配信のヘッダは `noindex` と `frame-ancestors` を持つ                              | コマンド   |
| `V13` | `AC6`        | ローカルの静的ビルドで Story の要素を選んだとき、仕様パネルは要素の行、画像の枠、振る舞いの文を出し、編集欄を出さない                                        | `S5`       |
| `V14` | `AC6`        | 組み立てた `/catalog/` で同じ操作をしたとき、`V13` と同じ結果になる                                                                                          | `S5`       |
| `V15` | `AC6`        | 手元の `storybook dev` で同じ操作をしたとき、仕様パネルは編集欄も出す                                                                                        | `S6`       |
| `V16` | `AC6`        | 共有用の `panel.json` を検索したとき、手元の絶対パスと原典の情報は 0 件になる                                                                                | コマンド   |
| `V17` | `AC7`        | #326 と #329 の状態を読んだとき、どちらも完了で閉じている                                                                                                    | コマンド   |

## コマンドで確認した結果

`develop`（`42e346cf`）の作業ツリーで、`apm install --frozen` と `pnpm --filter @fukuemon/docs-site run build` の後に実行した。

| 観点  | コマンド                                                                                                                                                                                                                            | 結果                                                                                                                                                                                                                                   |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `V1`  | `docs/screens/_common`、`docs/screens/index.md`、`*.fig`、`mocks/`、`interactions.json`、`embed-mock.js` を `find` で、`open-pencil` を `mise.toml`、`package.json`、`zensical.toml` と各パッケージの `package.json` で `grep` する | どれも 0 件                                                                                                                                                                                                                            |
| `V2`  | `node .agents/skills/write-screen-spec/scripts/copy-screen-templates.mts --diff`                                                                                                                                                    | 「テンプレートとの差分はない。」、`apm.yml` は `screens#screens-v0.4.1`                                                                                                                                                                |
| `V3`  | `pnpm run check:screens`                                                                                                                                                                                                            | 「OK: 画面仕様 13 件を検査した」                                                                                                                                                                                                       |
| `V4`  | `grep -rn "保存の操作"`（`playground-code` と `apps/playground` の Design Doc）                                                                                                                                                     | 0 件                                                                                                                                                                                                                                   |
| `V5`  | `apps/web/src`、`apps/playground/src`、`apps/web/e2e`、`docs/screens` の testid 201 件を集めて分類する                                                                                                                              | 種別の語を含む ID と接頭辞の無い ID は 0 件。`playground-code-table-*` の `table` は DB のテーブル、`playground-code-terminal-key-select` の `select` は「選択」の操作を表し、種別の語に当たらない。規約とテンプレートの例の ID は除く |
| `V7`  | `pnpm run check:screens:snapshots` と、PNG と `.bounds.json` の数え上げ                                                                                                                                                             | 「画面の区画はスナップショットと一致している」、24 組。`42e346cf` の [Docs の実行](https://github.com/Fukuemon/fukuemon.dev/actions/runs/49553560476) は success                                                                       |
| `V12` | `pnpm run check:closed-urls` と、`wrangler dev --local` で配信した `/screens/index.html` と `/catalog/` のヘッダ                                                                                                                    | 終了コード 0。`/screens/index.html` は `X-Robots-Tag: noindex` と `frame-ancestors 'none'`、`/catalog/` は `X-Robots-Tag: noindex` と `frame-ancestors 'self'`                                                                         |
| `V16` | `packages/ui/storybook-static/screens-panel/panel.json` を手元の絶対パスの接頭辞、`sourcePath`、`line`、`sha256`、`source` のキーで `grep` する                                                                                     | どれも 0 件。`mode` は `shared`、画面は 13 件                                                                                                                                                                                          |
| `V17` | `gh issue view 326`、`gh issue view 329`                                                                                                                                                                                            | どちらも `CLOSED`（`COMPLETED`）                                                                                                                                                                                                       |

## 録画で確認するシナリオ

- テストの名前は `S<番号> <シナリオ名>` にし、エビデンスのフォルダとファイルの名前に使う。
- 字幕はシナリオの文をそのまま使う。
- 撮影のための操作は、字幕に「(撮影のため、…)」と出す。

### `S1` 画面仕様書タブとナビの階層（`V9`）

spec は `apps/docs-site/e2e/tests/specs/acceptance/459/reader-screens-nav.e2e.ts` に置く。

- 前提 組み立てたドキュメントサイトで、画面仕様書の規約のページを開いている
- ならば 上部のタブに「画面仕様書」が 1 つだけあり、選ばれている
- かつ 「Screens」のタブが無い
- もし サイドバーの「サイト」の下の「ダイアログ」を開く
- ならば 「表示の設定ダイアログ」が 1 件並ぶ
- もし サイドバーの「プレイグラウンド」の下の「ダイアログ」を開く
- ならば 確認ダイアログ 4 件と「ファイル移動先選択ダイアログ」が並ぶ
- かつ サイドバーに「\_template」のページが無い

### `S2` apps/web の画面仕様書の画像（`V8`）

spec は `apps/docs-site/e2e/tests/specs/acceptance/459/reader-web-snapshots.e2e.ts` に置く。
例の 7 行を、1 本の録画で順に開く。

- 前提 組み立てたドキュメントサイトで、<画面>の画面仕様書のページを開いている
- もし 「画面」の区画の状態のタブを順に開く
- ならば <結果>

| #   | 画面                 | 結果                                                       |
| --- | -------------------- | ---------------------------------------------------------- |
| 1   | トップの庭           | 3 つの状態のタブの全てに画像があり、「未撮影」が無い       |
| 2   | プレイグラウンド一覧 | 「初期表示」のタブに画像があり、「未撮影」が無い           |
| 3   | 404 エラー画面       | 「初期表示」のタブに画像があり、「未撮影」が無い           |
| 4   | 表示の設定ダイアログ | 2 つの状態のタブの全てに画像があり、「未撮影」が無い       |
| 5   | 記事の一覧           | 「初期表示」に画像があり、「空表示」だけが「未撮影」である |
| 6   | 記事の詳細           | 3 つの状態に画像があり、「単発記事」だけが「未撮影」である |
| 7   | シリーズの詳細       | 「初期表示」のタブに画像があり、「未撮影」が無い           |

- 撮影のため、状態のタブの中の desktop と mobile の幅のタブも順に開く。

### `S3` ナビからビューアーを開き 3 ペインを連動させる（`V10`）

spec は `apps/docs-site/e2e/tests/specs/acceptance/459/reader-screens-viewer.e2e.ts` に置く。

- 前提 組み立てたドキュメントサイトで、画面仕様書の規約のページを開いている
- もし サイドバーの「ビューアー」を押す
- ならば 3 ペインビューアーが開き、左の一覧に画面 7 件とダイアログ 6 件が並ぶ
- もし 左の一覧で「記事の詳細」を押す
- ならば 中央に記事の詳細の画像とホットスポットが出る
- もし 中央のホットスポットを 1 つ押す
- ならば 右のペインに押した要素の名前と要素 ID が出る

撮影のため、右のペインを押した要素の詳細まで送る。

### `S4` ビューアーで状態、幅、ダイアログを切り替える（`V11`）

spec は `apps/docs-site/e2e/tests/specs/acceptance/459/reader-screens-viewer-switch.e2e.ts` に置く。
ビューアーはダイアログを今開いている画面に重ねて出すので、先に親の画面の「トップの庭」を開く。

- 前提 3 ペインビューアーで、記事の詳細を開いている
- もし 状態を「埋め込み起動後」に切り替える
- ならば 中央の画像が埋め込み起動後の画像に替わる
- もし 幅を「スマホ 375」に切り替える
- ならば 中央の画像がスマホの幅の画像に替わる
- もし 左の一覧で「トップの庭」を押す
- かつ 左の一覧で「表示の設定ダイアログ」を押す
- ならば トップの庭の画像にダイアログの画像が重なって出る
- もし ダイアログの要素を 1 つ押す
- ならば 右のペインにその要素の詳細が出る

撮影のため、右のペインを押した要素の詳細まで送る。

### `S5` 公開のビルドの仕様パネル（`V13`、`V14`）

spec は `packages/ui/e2e/specs/acceptance/459/reader-spec-panel.e2e.ts` に置く。
例の 2 行は、同じ spec を `BASE_URL` と `VARIANT` を変えて 2 回撮る。

- 前提 カタログで、「画面/記事」の「記事」の Story を開いている
- もし 下のパネルの「画面仕様」タブを開く
- かつ 「選択」を押し、Story の記事の題を押す
- ならば 仕様パネルで記事の題の行が選ばれ、画像の枠と振る舞いの文が出る
- かつ 振る舞いの文の編集欄とファイルの選択が出ない

| #   | 配信                                       | `BASE_URL`                                                             | `VARIANT`              |
| --- | ------------------------------------------ | ---------------------------------------------------------------------- | ---------------------- |
| 1   | ローカルの静的ビルド                       | 渡さない（`build-storybook` を `vp preview` でポート 6126 に配信する） | `ローカルの静的ビルド` |
| 2   | 組み立てたドキュメントサイトの `/catalog/` | `http://localhost:<ポート>/catalog/`                                   | `組み立て出力`         |

- 記事の題の行は、構成要素の表の「記事タイトル」である。
- 「選択」の後は選択の層がプレビューを覆うので、記事の題の中心の座標を押す。

### `S6` 手元の仕様パネルの編集欄（`V15`）

spec は `packages/ui/e2e/specs/acceptance/459/maintainer-spec-panel-local.e2e.ts` に置く。

- 前提 手元で storybook を起動し、「画面/記事」の「記事」の Story を開いている
- もし 下のパネルの「画面仕様」タブを開く
- かつ 「選択」を押し、Story の記事の題を押す
- ならば 仕様パネルで記事の題の行が選ばれ、画像の枠と振る舞いの文が出る
- かつ 振る舞いの文の編集欄が出る

- `pnpm --filter @fukuemon/ui run storybook` で起動し、`BASE_URL=http://localhost:6106` を渡す。
- 編集欄には書き込まず、ファイルも選ばない。仕様書の Markdown を変えない。

## 撮り方

撮る前に `apm install --frozen` と `pnpm --filter @fukuemon/docs-site run build` を実行する。
録画は 1 本ずつ撮り、エビデンスは `collect.mts` でまとめる。

```sh
pnpm --filter @fukuemon/docs-site run capture:acceptance
node .agents/skills/capture-evidence/scripts/collect.mts apps/docs-site/e2e/tests/evidence/.playwright/改修後.json apps/docs-site/e2e/tests/evidence

VARIANT=ローカルの静的ビルド pnpm --filter @fukuemon/ui run capture:acceptance --grep "S5 "
BASE_URL=http://localhost:<ポート>/catalog/ VARIANT=組み立て出力 pnpm --filter @fukuemon/ui run capture:acceptance --grep "S5 "
BASE_URL=http://localhost:6106 pnpm --filter @fukuemon/ui run capture:acceptance --grep "S6 "
node .agents/skills/capture-evidence/scripts/collect.mts packages/ui/e2e/evidence/.playwright/<VARIANT>.json packages/ui/e2e/evidence
```

- `/catalog/` は、`apps/docs-site` で `pnpm exec wrangler dev --local --port <ポート>` を起動して配信する。
- `S6` の録画と静止画に、手元の絶対パスとユーザーの名前が写っていないことを、1 秒ごとの一覧で確認してから上げる。
- エビデンスは、検証の pull request の会話のコメントに上げる。

## 実施の結果

担当者が録画を見て、結果に OK か NG を書く。

| シナリオ                                              | 担当者 | 実施日 | 結果 |
| ----------------------------------------------------- | ------ | ------ | ---- |
| `S1` 画面仕様書タブとナビの階層                       |        |        |      |
| `S2` apps/web の画面仕様書の画像                      |        |        |      |
| `S3` ナビからビューアーを開き 3 ペインを連動させる    |        |        |      |
| `S4` ビューアーで状態、幅、ダイアログを切り替える     |        |        |      |
| `S5` 公開のビルドの仕様パネル（ローカルの静的ビルド） |        |        |      |
| `S5` 公開のビルドの仕様パネル（組み立て出力）         |        |        |      |
| `S6` 手元の仕様パネルの編集欄                         |        |        |      |

## 受け入れの spec を消す順

#459 を閉じた後に、2 つの pull request で消す。

1. `specs/acceptance/459/` の spec だけを消す pull request を作る。テストのファイルだけの差分なので、`check:weakened-verification` を通る。
2. `S1` と `S2` だけが使う `apps/docs-site/e2e/tests/selectors/zensical.ts` を、別の pull request で消す。

この文書は記録として残す。
