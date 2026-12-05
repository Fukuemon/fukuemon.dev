---
type: context
title: テスト
description: テストの種類ごとに保証すること、カバレッジを求める対象、E2E と見た目の回帰の範囲、トップの性能の測り方、実行に要る環境、テストの書き方と変更ごとに足すテスト
status: draft
governs:
  - packages/content-model/
  - apps/playground/test/
  - packages/ui/vite.config.ts
  - apps/web/vitest.config.ts
  - apps/playground/vitest.config.ts
  - packages/sql-runtime/vitest.config.ts
  - packages/go-runtime/vitest.config.ts
  - packages/node-runtime/vitest.config.ts
  - packages/runtime-bridge/vitest.config.ts
  - packages/playground-project/vitest.config.ts
  - scripts/measure-top-lighthouse.mjs
  - scripts/measure-top-intro.mjs
  - apps/web/scripts/lighthouse-judge.ts
  - scripts/build-docs-source.test.mjs
verified_commit: 951eb5d
---

# テスト

## Test Types and Guarantees

テストの種類ごとに、保証することと置き場は次のとおり。

| 種類           | 対象                                                                                           | ツール                    | 保証すること                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unit           | `packages/content-model` の関係グラフ、シリーズ、目次                                          | Vitest                    | 関係グラフの構築と検証、シリーズのチェック、目次の組み立ての分岐をすべて踏む                                                                                                                                                                                                                                                                                                                                                                                                             |
| unit           | `apps/playground/public/` の `_headers` と `_redirects`（`apps/playground/test/`）             | Vitest                    | cross-origin isolation のヘッダを `/code/*` にだけ、COEP を DB の Web Worker のスクリプトにだけ、nosniff、Referrer-Policy、HSTS、frame-ancestors をすべてのパスに返し、`/` だけをリダイレクトする                                                                                                                                                                                                                                                                                        |
| ビルドの検証   | `contentId` の重複、解決できない `related`、両方向に書いた `related`、シリーズの構造と `order` | ビルドそのもの            | チェックの抜けを本番へ出さない。テストではなくビルドを失敗させる                                                                                                                                                                                                                                                                                                                                                                                                                         |
| unit           | ドキュメントサイトの写しのリンクの書き換え（`scripts/build-docs-source.test.mjs`）             | node:test                 | 載せた文書へのリンクを並べた先の位置へ、載せていないファイルへのリンクを GitHub の URL へ書き換え、コードと外の URL と実在しないリンク先を変えない。docs workflow で流す                                                                                                                                                                                                                                                                                                                 |
| unit           | `packages/sql-runtime` の SQL の実行と、Web Worker で動かす DB                                 | Vitest                    | 本物の PGlite で、複数の文の取り消し、100,000 行で切る処理、エラーのコードと位置、Web Worker の読み込みの失敗と異常終了からの作り直し、ワイヤプロトコルの受け渡しとトランザクションの間の待ち、初期データの SQL を 1 回だけ流すことを踏む                                                                                                                                                                                                                                                |
| unit           | `packages/go-runtime` の Yaegi で Go を動かす処理（`go/`）                                     | `go test`                 | `syscall/js`、`syscall`、`unsafe`、`os/exec` の import が失敗すること、ディレクトリの package の import を解決できること、終了コードとテストの関数を集められることを確認する                                                                                                                                                                                                                                                                                                             |
| unit           | `packages/go-runtime` の `GoRunner` と、Web Worker の `fetch` の差し替え                       | Vitest                    | Web Worker のモックで、実行、止める、package ごとのテスト、読み込みと Web Worker の失敗と、ほかの origin へのリクエストを止める処理を踏む                                                                                                                                                                                                                                                                                                                                                |
| unit           | `packages/node-runtime` の、WebContainers に依らない処理                                       | Vitest                    | WebContainers を使わないテスト用の実装で、ファイルのツリーと操作、プロセスの出力と終了、ポート、起動の失敗と 30 秒の上限、破棄の分岐を踏む                                                                                                                                                                                                                                                                                                                                               |
| unit           | `packages/runtime-bridge` の、実行環境の登録と、Node のコードと PGlite のつなぎ                | Vitest                    | 中継の行の形式、メッセージの組み直し、`SSLRequest` と `CancelRequest` の扱いを確認する。中継のスクリプトは、本物の Unix ドメインソケットで動かす。つなぎは、偽の Node の実行環境と DB で、登録、張り直し、DB を読み込めないときの `ErrorResponse` を踏む                                                                                                                                                                                                                                 |
| unit           | `apps/playground/src/` の React の外のモジュール                                               | Vitest                    | プロジェクトの JSON の検証、入力欄と実行中の状態、実行計画のツリー、結果の表の行とページを組む処理、Go のファイルの操作と保存と出力の分岐を踏む                                                                                                                                                                                                                                                                                                                                          |
| unit           | `apps/playground/src/project/` のサンプルの Hono のサーバーのコード                            | Vitest                    | Hono のサンプルと React と Hono のサンプルのルートを `app.request` で呼び、状態のコードと JSON を確認する。サンプルの hono のバージョンが、apps/playground の devDependencies の hono と同じであることも確認する。npm install、開発サーバー、ポートは WebContainers の動きなので、ブラウザでの動作確認で確認する                                                                                                                                                                         |
| コンポーネント | `packages/ui` の Base と Case の React のコンポーネント（`src/**/*.test.{ts,tsx}`）            | Vitest の Browser Mode    | Playwright の chromium で描画し、押せる領域の大きさ、フォーカスの移り方、キーの操作、強制カラーモードの見た目を確認する。触る端末の押せる領域は、タッチのエミュレーションで確認する（`*.coarse.test.tsx`）                                                                                                                                                                                                                                                                               |
| story          | `packages/ui` の story（`src/**/*.stories.tsx`）                                               | `@storybook/addon-vitest` | 全ての story が描画のエラーなく出て、a11y のアドオンの違反が無い                                                                                                                                                                                                                                                                                                                                                                                                                         |
| E2E            | `packages/ui` のカタログの Show code（`packages/ui/e2e/specs/`）                               | Playwright                | Docs のページの Show code が、story のソースから作ったコードを出す                                                                                                                                                                                                                                                                                                                                                                                                                       |
| E2E            | 記事の一覧から記事を開く（`apps/web/e2e/tests/specs/`）                                        | Playwright                | 一覧の 1 本目の記事の題を押すと、その記事のページが開き、見出しが一覧の題と同じになる                                                                                                                                                                                                                                                                                                                                                                                                    |
| E2E            | プレイグラウンドの一覧（`apps/web/e2e/tests/specs/playground/`）                               | Playwright                | ヘッダーから `/playground` が開き、React（Vite）、React と Hono、Hono、Node の HTTP サーバー、PostgreSQL の名前が並ぶ。リンクは `project` の無いサンプルの URL を同じタブで開く。幅 375px で、`/playground` のリンクが画面の幅に収まり、44×44 px 以上を押せる。Tab でサンプルに順に移れる                                                                                                                                                                                                |
| E2E            | 記事のページの表、図、コードブロックの枠（`apps/web/e2e/tests/specs/articles/`）               | Playwright                | 本文の列からあふれた表、図、コードブロックの枠にだけ、右に続きがある間、右端を背景の色で薄くする。動きを減らす設定では、右端まで送ったときに一度に消す                                                                                                                                                                                                                                                                                                                                   |
| E2E            | コードブロックのコピーの吹き出し（`apps/web/e2e/tests/specs/articles/`）                       | Playwright                | コピーのボタンを押すと出る吹き出しが、1 行目の字とボタンの枠に重ならない                                                                                                                                                                                                                                                                                                                                                                                                                 |
| E2E            | 表示の設定（`apps/web/e2e/tests/specs/settings/`、`specs/garden/garden-settings.e2e.ts`）      | Playwright                | 設定の面がキーボードだけで開閉でき、2 つのスイッチと季節と時間帯の帯が保存した値で出て、切り替えた値がページをまたいで残る。選んだ季節と時間帯がトップの庭の場面になる。アニメーションのオフで筆の線とカメラが動かなくなり、イントロをもう一度見るボタンでイントロが流れる                                                                                                                                                                                                               |
| E2E            | トップの最初の訪問のイントロ（`apps/web/e2e/tests/specs/garden/garden-intro.e2e.ts`）          | Playwright                | 最初の訪問だけにイントロが出て、色を差してから 4.5 秒より前には終わらない。終わる時刻の上限は、E2E では確認しない。SwiftShader では時刻が後ろへずれるためである。上限は、GPU のあるローカル環境で測る。スキップする操作をすると、庭の最後の状態になる。色が差した後、「スキップ」は時間帯の色に替わる。イントロの間は、ヘッダーと和紙の文にフォーカスが移らない。場面の準備が 6 秒で終わらないときは、ふつうのページになる。イントロの間も h1 がアクセシビリティツリーにある             |
| E2E            | トップの庭の舞う物（`apps/web/e2e/tests/specs/garden/garden-falling.e2e.ts`）                  | Playwright                | 冬の雪、秋の紅葉、夏の夜の蛍が動き続け、夏の昼は舞う物が出ずに庭の絵が動かない。アニメーションをオフにすると舞う物が止まり、オンに戻すと動き出す                                                                                                                                                                                                                                                                                                                                         |
| 見た目の回帰   | スタイリングに触れる変更                                                                       | E2E のエビデンスの静止画  | 変更の前後で画面の見た目が意図せず変わらない                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| E2E            | 背景の墨の絵（`apps/web/e2e/tests/specs/garden/garden-background.e2e.ts`）                     | Playwright                | 庭を出す訪問では背景を出さず、SVG を取得しない。庭を出さない訪問では SVG を取得する。霞は、アニメーションがオンのときだけ流れ、オフ、表示の設定を保存せずに OS で動きを減らす設定にしたとき、JavaScript が動かないときは止まる。ハイコントラストでは背景を出さない。止まった背景の絵のライトとダークが、基準のスナップショットと同じに出る。記事の一覧とプレイグラウンドの一覧にも背景が出て、霞がアニメーションの設定に従う。記事の本文のページには背景の要素を置かず、SVG を取得しない |
| 見た目の回帰   | トップの止めた庭の絵（`apps/web/e2e/tests/specs/garden/`）                                     | Playwright                | 4 つの季節と 4 つの時間帯を固定し、アニメーションを止めた 16 通りの庭の絵が、基準のスナップショットと同じに出る。WebGL を使えないときは、庭を出さずにふつうのページが出る。ふつうのページに技術スタックの文と活動の役職が出ず、活動が団体の公式のページへのリンクで出て、同じタブで開く                                                                                                                                                                                                  |

`apps/web` の Astro のコンポーネントの単体テストは書かない。  
Astro のコンポーネントは静的な HTML を出すだけで、分岐は `ContentRef` を作る側にある。

`packages/ui` の React のコンポーネントは、Browser Mode で単体テストを書く。  
story の `play` は状態を作るだけにし、確認することは `composeStories` で story を読む `*.test.tsx` に書く。

カバレッジの対象は、それぞれの package の `vitest.config.ts` の `coverage.include` に書く。  
次の 5 つの package は、対象のファイルを 1 つずつ列挙する。  
`packages/content-model`、`apps/web`、`packages/sql-runtime`、`packages/go-runtime`、`packages/playground-project` が該当する。  
ファイルを列挙する 5 つの package では、列挙し忘れたファイルはカバレッジのチェックを受けない。  
`apps/playground`、`packages/node-runtime`、`packages/runtime-bridge` は、`src/**/*.ts` の glob で対象を取る。対象に入れないファイルは `coverage.exclude` に書く。  
この 3 つでは、`src/` に足した `.ts` のファイルはそのまま対象に入る。

`packages/content-model` の `graph.ts`、`toc.ts`、`series.ts` には、分岐、関数、行、文のカバレッジ 100% を求める。  
次の 4 つは、誤っても画面が出るので目視では気づけない。  
4 つの処理の分岐をすべて踏む。

- 解決できない `related` の検出。誤ると、関連するコンテンツがエラーを出さずに表示されなくなる。
- 両方向に書いた `related` の検出。誤ると、両方向に書いた関連の片側だけを消しても、関連が出続ける。
- 逆参照の導出。誤ると、片側にしか関連が出なくなる。
- `contentId` の重複の検出。誤ると、別のコンテンツが同じ ID を持ち、参照先が決まらなくなる。

`packages/content-model` は Astro に依存しないので、Astro を起動せずに分岐を網羅できる。  
packages/content-model の ADR-0003: [@fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする](../packages/content-model/adr/0003-astro-independence.md)

`apps/web` には、分岐、関数、行、文のカバレッジ 90% を求める。  
対象は、次のモジュール。

- `src/features/top-garden/` の、墨の絵の SVG を作る `layout.ts` と `rng.ts`（直下）と、`ink/` の `brush.ts`、`ink-art.ts`、`ink-svg.ts`、`ink-trees.ts`
- `src/features/top-garden/ink/` の、背景の mask の SVG を作る `ink-background.ts`
- `src/features/top-garden/ink/` の、イントロの墨の絵と署名の SVG を `.ink-gate` に挿入する HTML の文字列にする `ink-gate-fragment.ts`
- `src/features/top-garden/scene/` の、時間帯と季節から場面の色を決める `scene-colors.ts`
- `src/features/top-garden/stage/` の、季節と時間帯を返す `season.ts`、最初の訪問かを返す `visit.ts`、季節と時間帯を `html` に書き庭を出すかを決める `stage.ts`
- `src/features/og-image/og-image.ts`（ページの題と墨の絵から、1200×630 の OG 画像の PNG を描く）
- `src/components/sign/sign.ts`（署名の SVG を HTML に置く形にする）
- `src/components/site-nav.ts`（ヘッダーのリンクの `aria-current` を返す）
- `src/components/site-settings/settings.ts`（表示の設定を読み、`html` に書き、保存する）
- `src/lib/subset-fonts.ts`（ビルドの後に、見出しの書体のファイルを使う字だけに作り直し、Zen Old Mincho と BIZ UDGothic の使う字の無い分割の `@font-face` を CSS から削除する）

`src/lib/` では、次のモジュールも対象。

- 公開するかを判定し、記事ごとにシリーズの中の位置と前後の記事へのリンクを返す `content/article-pages.ts`
- contentId の重複と `related` の誤りに、原稿のパスを付けて throw する `content/article-graph.ts`
- 一覧に載せる記事の並びと、シリーズのページに載せる記事の読む順を返す `content/article-list.ts`
- RSS の文書を組む `content/rss.ts`
- `mermaid` のフェンスを SVG にする `rehype-mermaid.ts`
- 和文の間の改行を消す `rehype-ja-linebreak.ts`
- 表と図を横に送れる枠で包む `rehype-scroll-box.ts`
- 指定した言語のコードフェンスを要素に置き換える `rehype-fence.ts`
- `playground` のフェンスを実行環境のボタンにし、Node の実行環境を埋め込む記事に外部の画像と埋め込みがあると throw する `playground/rehype-playground.ts`
- プロジェクトのディレクトリを読み、schema で検証して JSON に変換する `playground/project.ts`
- 原稿から埋め込みの名前を集める `playground/embeds.ts`
- プロジェクトの JSON のページを並べ、2 本の記事が同じプロジェクトを指すと throw する `playground/project-pages.ts`
- Node の実行環境を埋め込むページに、cross-origin isolation のヘッダを返す規則を出力の `_headers` に足す `playground/isolation-headers.ts`

`apps/web/scripts/` の次のファイルも、カバレッジの対象に入れる。

- トップの Lighthouse の合否の集計を行う `lighthouse-judge.ts`

次の 5 つには、分岐、関数、行、文のカバレッジ 90% を求める。`apps/playground`、`packages/sql-runtime`、`packages/go-runtime`、`packages/node-runtime`、`packages/runtime-bridge` である。  
`packages/playground-project` には、分岐、関数、行、文のカバレッジ 100% を求める。

`packages/playground-project` は、`src/index.ts` を対象にする。

`apps/playground` の対象は、`src/**/*.ts` のうちテストのファイルを除いたものである。  
`apps/playground` の React のコンポーネントと、各ツールの `main.tsx`（`.tsx`）は、対象に入れない。

`packages/sql-runtime` は、`src/index.ts`、`src/lossless-json.ts`、`src/worker/database.ts`、`src/worker/handler.ts` の 4 つを対象にする。  
`packages/go-runtime` は、`src/index.ts`、`src/worker/runner.ts`、`src/worker/guard.ts`、`src/worker/parts.ts` の 4 つを対象にする。  
`packages/sql-runtime` と `packages/go-runtime` の `src/worker/index.ts` と `src/worker/worker.ts` は、対象に入れない。  
2 つは `Worker` と `import.meta.url` を使い、Node では動かないためである。  
2 つのファイルは、テストする `database.ts` と `handler.ts`（`go-runtime` では `runner.ts`、`guard.ts`、`parts.ts`）を呼ぶだけにする。  
`packages/go-runtime` の `test` の script は、Vitest の後に `go test` を実行するので、`mise.toml` の Go が要る。

`packages/node-runtime` は、`src/**/*.ts` を対象にする。  
`packages/node-runtime` のテストのファイルと、テスト用の実装を置く `src/test/` は除く。  
`packages/node-runtime` の `src/webcontainer/index.ts` と `src/index.ts` は、対象に入れない。  
WebContainers はブラウザでしか動かないためである。  
`src/webcontainer/` のうち、WebContainers を動かさない処理（初期ファイルを mount に渡すツリーの形にする `tree.ts`）は、別のファイルに分けて対象に入れる。  
`src/webcontainer/index.ts` と `src/index.ts` の動きは、ブラウザでの動作確認で確認する。

`packages/runtime-bridge` は、`src/**/*.ts` と、中継のスクリプトを束ねる Vite の plugin の `vite.ts` を対象にする。  
テストのファイル、テスト用の実装を置く `src/test/`、型の宣言（`.d.ts`）は除く。  
中継のスクリプトの入り口 `src/relay/main.ts` も、対象に入れない。  
`src/relay/main.ts` は、実行環境の中の Node の標準入出力を `src/relay/server.ts` につなぐだけで、`server.ts` はテストが踏むためである。

E2E を足すのは、ビルドは通るが表示の意味が誤っているケースだけにする。  
静的なサイトなので、ビルドが通れば大半のページは出る。  
[PRD](../docs/PRD.md#success-metrics) の成功条件に対応しない E2E を書かない。  
増やすほど失敗しやすくなり、失敗したときに直す動機が働かない。

カタログの回帰の E2E は、Storybook の実験的な機能 `experimentalCodeExamples` に頼る Show code を確認する。  
Storybook のバージョンを上げると動きが変わることがあり、画面を開かないと気づけないためである。  
この E2E は、pull request の CI（`.github/workflows/e2e.yml`）で、サイトの E2E と並べて実行する。  
`pnpm run check` では実行しない。  
Storybook のバージョンを上げる pull request でも、CI が同じ E2E を実行する。

見た目の回帰のチェックは、E2E のエビデンスの静止画を、変更の前後で並べて比べる。  
ADR-0003: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../docs/adr/0003-e2e-per-app.md)  
サイトの E2E は `apps/web/e2e` に置き、spec は `apps/web/e2e/tests/specs/` に置く。  
ADR-0003: [E2E をアプリの `e2e/` に置き、共有するものを `packages/e2e` に置く](../docs/adr/0003-e2e-per-app.md)  
サイトの E2E は、ビルドした `apps/web/dist/` を配信して実行する。実行の方法は [E2E のテスト](testing/e2e.md#running-tests) にある。  
トップの庭の spec は `apps/web/e2e/tests/specs/garden/` に置く。  
記事のページの表と図の枠とコードブロックのコピーの吹き出しの spec は、`apps/web/e2e/tests/specs/articles/` に置く。  
どちらにも E2E の lint の規則が掛かる。  
庭の spec だけは、project `garden` が SwiftShader で流す。

記事のページの表、図、コードブロックの枠の右端の薄い色は、CSS の scroll-driven animation だけで出し分ける。  
あふれたときだけ薄い色が出ることは、ブラウザで描画しないと確認できない。そのため、E2E で確認する。  
コードブロックのコピーの吹き出しが、1 行目の字とボタンの枠に重ならないことも、ブラウザで描画して矩形を比べる E2E（`code-copy-feedback.e2e.ts`）で確認する。  
次の spec は、シリーズ「このサイトの記事で使われる構成要素」の記事 `article-elements/body-and-figure` に依存する。  
`scroll-box-fade.e2e.ts`、`code-copy-feedback.e2e.ts`、`garden-background.e2e.ts` が該当する。  
その記事の本文を変えるときは、spec が見る語（表の列の名前、コードの語）を残す。

トップの庭は、Playwright のスクリーンショットの比較で確認する。  
庭は WebGL で描き、目で比べても色の小さな違いに気づけないためである。  
実行の方法は [E2E のテスト](testing/e2e.md) にある。

`apps/web/src/features/top-garden/ink/` の線を変えたら、背景の SVG（`apps/web/src/components/ink-background/ink-background.svg`）を書き出し直す。  
リポジトリの直下で `pnpm --filter @fukuemon/web exec vitest run src/features/top-garden -u` を実行する。

### トップの性能を測る

トップの Lighthouse の値は、リポジトリの直下で `pnpm run build` の後に `pnpm run measure:top` で測る。  
最初の訪問のイントロは Lighthouse の記録が終わるより後まで続くので、最長のタスクとコマ落ちを `pnpm run measure:top-intro` で測る。  
引数と測る条件は、`scripts/measure-top-lighthouse.mjs` と `scripts/measure-top-intro.mjs` の先頭のコメントにある。  
どちらも、Playwright の Chromium を入れて動かす。  
`measure:top` は、引数を付けないときに GPU を Metal で描くので、macOS で動かす。  
`measure:top-intro` は、GPU を Metal に固定するので、macOS で動かす。  
結果の `lighthouse-results/` と `intro-results/` は、Git で追跡しない。

PRD の性能の要求の合否は、[apps/web の ADR-0010](../apps/web/adr/0010-top-lighthouse-measurement.md) の条件で判定する。

- 庭を出すトップは引数を付けずに、庭を出さないトップは `--visit reduced-motion` だけを付けて測る。ほかの引数を付けて測った値は、合否に使わない。
  - 合否に使える条件で測ったかは、summary の `adrConditions` が true かで確認する。
- 合否には、`lighthouse-results/` の `<日時>-<条件>-summary.json` の `judged.median` を使う。同じファイルの `median` は全ての回の中央値で、合否に使わない。
  - `judged` は、庭を出すトップでは `lcpIsFcp` の回を除いて中央値を取る。除いた回数は `excludedRuns` に、残った回数は `keptRuns` にある。
  - 全ての回を除いたときは、`judged.median` が null になる。途中の回が失敗したときは、`judged` を書かない。
  - `excludedRuns` が 3 以上のときは、5 回を 1 度だけ測り直す。測り直しても 3 以上のときは、判定せず、そのことを記録する。
- トップの性能を変える pull request には、合否の値に加えて、`--throttling devtools` で測った値を参考に添える。

値は手元の負荷で変わり、本番の配信とも違う。

- `lighthouse-results/` の結果の JSON には、実行の前と後のロードアベレージと、Lighthouse の `benchmarkIndex` を書く。
- 2 回目以降の訪問として再現するのは、`fd-top-seen` の値だけである。本番の `/_astro/` は長くキャッシュされるので、実際の 2 回目以降の訪問とは通信の条件が違う。

## Runtime Requirements

- unit test は Node.js の上で動かし、ブラウザの環境を要求しない。
  - 例外は、`apps/playground` の次の 2 つのテストである。DOM を組むので、jsdom の上で動かす。
    - `src/code-editor/search-panel.test.ts`: CodeMirror の検索のパネル
    - `src/layout/usePaneFocus.test.tsx`: ペインのフォーカスの hook
  - `packages/ui` のコンポーネントと story のテストは、Browser Mode で Playwright の chromium の上で動かす。
- 手元では、単体テストを `vitest run --since-last-run` で絞って流してよい。
  - experimental のフラグで、Vitest を上げると動きが変わりうる。
  - package のディレクトリで `pnpm exec vitest run --since-last-run` を実行する。
    流すのは、このフラグを付けた前回の実行の後に、読んだファイルが変わったか消えたテスト、記録の無いテスト、前回に失敗したテストファイルである。
    フラグを付けない実行は、記録を更新しない。
  - `--coverage` を付けない。読んだファイルだけが集計に入り、カバレッジの閾値の判定が全体の実行と変わるためである。
  - `packages/ui` では使えない。`packages/ui` の Vitest は `vite-plus` の同梱のバージョンで、5.1 より古い。
    Browser Mode のテストは記録を持たないので、5.1 に上げても、フラグを付けると全てを流す。
  - 次の変更は検出しない。疑わしいときは、フラグを付けずに全てを流す。
    - テストが `fs` で読むファイル（`apps/playground/public/_headers`、`sign.svg`、書体のファイルなど）の変更
    - 前回の実行に無いファイル（新しい `.env` や `__mocks__`）の追加
    - 古い mtime で置き換えたファイル
  - CI では使わない。CI の checkout には前回の実行の記録が無く、毎回全てを流すためである。
  - E2E の実行は、このフラグで絞らない。
- E2E を足すときは、ビルド済みの `dist/` を静的に配信して実行し、dev server を対象にしない。
  - Astro の dev と build で出力が違う場合があり、本番に近い側をチェックする。
- 見た目の回帰の配信のポートと環境変数は、[E2E のテスト](testing/e2e.md) にある。外部のサービスは、未定。

## Mocking and Test Data

未定。

## Required Tests

- 追加した分岐は、その分岐を誤ったときに失敗するテストで踏む。テストファーストは求めない。
- 対象のファイルを列挙する package に新しい純粋なモジュールを足したら、テストと同時に `vitest.config.ts` のカバレッジの対象に加える。
- スタイリングに触れる変更では、見た目の回帰をチェックする。
- リリースの前には、CI の `pnpm run check` を通す。
  - deploy の条件は [operations.md](operations.md#deployment-conditions) にある。

次のテストは書かない。

- 実装を誤っても失敗しないテスト。カバレッジの数字を満たすためだけのテストは、保守の手間だけを増やす。
- フレークするテスト。直すか消す。1 名の運用では、無視されるテストはないのと同じで、ノイズになる。

チェックが実行されなかったことを、通ったとして扱わない。  
扱いは [conventions.md](conventions.md#check-exclusions) にある。

### テストの書き方

- テスト名は、条件と結果を述べる。名前だけで何を誤ったかが分かるようにし、周りのテストの言い回しに揃える。
- 1 つのテストに `expect` を 1 つ置き、Arrange、Act、Assert の順に並べる。
  - テーブル駆動のテストは 1 行を 1 つのテストとし、同じ規則に従う。
- 構造を持つ結果は、`toStrictEqual` を使い、1 つの `expect` で全体を比べる。
  - フィールドごとのチェックは最初の不一致で止まり、残りの不一致を隠す。
