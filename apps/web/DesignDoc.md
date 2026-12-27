---
type: feature-design
title: サイト（apps/web）
description: fukuemon.dev のページを Astro でビルドするアプリの目的、範囲、原稿からビルドの出力までの流れ、JavaScript なしで読めること、表示の設定、動きの規則の例外
status: draft
governs:
  - apps/web/
verified_commit: unverified
---

# サイト（apps/web）

## Purpose

`fukuemon.dev` のトップ、記事の一覧、記事、シリーズ、プレイグラウンドの一覧のページを、ビルドのときに静的な HTML にする。  
全体の構成、ホスト名、URL の構成は [全体の Design Doc](../../docs/design/DesignDoc.md) にある。

- ADR: [Starlight を使わず、Astro だけで画面を組み、コードの見た目に Expressive Code を使う](adr/astro-without-starlight.md)

## Scope

持つもの。

- ページ、レイアウト、サイトのヘッダー
- 原稿の読み込みと、`ContentRef` への正規化
- Markdown を HTML にする rehype のプラグイン
- 記事に埋め込む実行環境のプロジェクトの JSON と、`_headers` の出力
- 表示の設定の値の型と、読み書きの関数
- ライトとダークを選ぶボタンと、コードの実行環境へのリンクに選んだ値を付ける処理
- トップの水墨の門と立体の庭。詳細は [トップの庭の Design Doc](../../docs/design/features/top-garden/DesignDoc.md) にある。

持たないもの。

- トークンとコンポーネントの定義。[デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md) にある。
- 記事とシリーズの schema と関係グラフ。[Content Model の Design Doc](../../packages/content-model/DesignDoc.md) にある。
- プレイグラウンドのツール。`apps/playground` が持つ。

## Structure and Flow

### ディレクトリ

`src/` は、`fvsa` の層（[層と置き場](../../context/conventions/code-layers.md)）で分ける。

```text
apps/web/src/
  pages/                 組み立ての場所。URL ごとのページ
  layouts/               組み立ての場所。ページの外枠
  content.config.ts      組み立ての場所。collection と loader の定義
  content/               記事とシリーズの原稿。層に入れない
  styles/                サイト全体の CSS
  features/
    articles/            記事の一覧、詳細、シリーズ、埋め込み
    playground-catalog/  /playground の一覧、記事に埋め込むプロジェクトの JSON、_headers の規則
    og-image/            OG 画像
    ink-gate/            水墨の門と署名の SVG、背景の薄墨の絵の生成
    garden-scene/        three で庭を描く場面のバンドルと和紙の制御
    garden-stage/        トップの head で季節、時間帯、庭とイントロの表示を決める処理
    profile/             プロフィールの HTML と、書いている人の情報
    site-settings/       トップの表示の設定の面と歯車のボタン
  infrastructure/        記事とシリーズの取得
  domain/                記事の一覧とつながりの計算、庭の座標、イントロの時刻、季節と時間帯の判定
  shared/                2 つ以上の機能かレイアウトが使う、業務の知識を持たない部品と処理
```

- `shared/` には、サイトのヘッダー、背景の薄墨の絵、署名、表示設定の読み書きと全ページ `head` のスクリプト、ボタングループの帯のスタイル（`band/`）のうち、2 つ以上の機能かレイアウトが使うものを置く。
- rehype のプラグイン、フォントのサブセット、ビルド時の origin の解決と置き換え（`origins.ts`、`build-origins.ts`）は、`astro.config.ts` が使うので、`shared/` に置く。
- プレイグラウンドの origin は、記事の埋め込みと `/playground` の一覧の両方が使うため、`shared/` に置く。
- 業務の知識を持たない乱数は `shared/lib/` に置き、2 つ以上の機能から使う。`domain/` からも使ってよい。
- `pages/` と `layouts/` には業務の処理を置かず、データの取得には `infrastructure/` を、計算には `domain/` と機能をそれぞれ呼び出す。
- `pages/index.astro`（組み立ての場所）は、`ink-gate`、`garden-scene`、`garden-stage`、`profile`、`site-settings` の 5 つの機能を組み合わせる。`garden-scene` と `ink-gate` の `?worker&url` も `pages/index.astro` から `garden-stage` へ渡す。
- E2E の `data-testid` と画面仕様書の画面 ID の `top-garden` は維持する。
- `astro:content` に触れるのは、`content.config.ts` と、記事とシリーズを取得する `infrastructure/` だけにする。

- ADR: [データソースの切り替え点を content.config.ts の loader の 1 か所にし、ページから astro:content を直接読まない](adr/content-loader-and-lib-content.md)

### ビルドの出力

rehype のプラグインのうち、次の 2 つは Expressive Code より前に動き、フェンスを拾う。

- `playground` のフェンスの位置に、`playground.json` の `open` が指すファイルをコードブロックとして出力する。
  - 次の埋め込みまでの本文に、直前の埋め込みの ID を対応させる。
  - ADR: [直前の埋め込みを節のコードとし、実行環境の起動後は自動で切り替えない](adr/section-code-from-preceding-embed.md)
- Mermaid の記法で書いた図を、Pele で SVG にする。
  - ADR: [mermaid の図を、ビルドでも島でも Pele で SVG にする](adr/mermaid-with-pele.md)

ビルドは、記事に埋め込む実行環境のプロジェクトの JSON を `/playground-projects/<contentId>/<埋め込みの名前>.json` に出力する。  
コードの実行環境を埋め込むページの URL を出力の HTML から集め、cross-origin isolation のヘッダを返す規則を、出力の `_headers` に足す。  
規則を作る関数は `src/features/playground-catalog/isolation-headers.adapter.ts` にある。

書体のサブセットが CSS を書き換えるので、全ての書体を処理した後に、書き換えた CSS のファイル名を中身の hash で 1 回だけ付け直す。  
`/_astro/` 配下は `immutable` で長く保存するため、中身が変わればファイル名も変える必要があり、途中で付け直すと後の書体の書き換えで中身とファイル名が合わなくなる。

### 記事と埋め込み枠

埋め込みがある記事では、ペインを切り替えるバーと、スマホで下から引き上げる面を記事のページに置く（未実装）。  
PC では本文と面を左右に並べる。  
バーのペインまたは本文の「実行環境を開く操作」を初めて押したときに iframe を作り、それまでは開く教材の ID だけを替える。  
面の高さや位置を変えるときは、ページを読み込み直さないように、1 つの iframe を同じ位置に置いたまま CSS を変える。

- ルートの ADR: [cross-origin isolation のヘッダを、コードの実行環境のパスと、それを埋め込む記事の URL にだけ返す](../../docs/adr/cross-origin-isolation-scope.md)
- 記事は読んでいる節に対応する埋め込みの ID と、枠が開いている教材の ID を照合する。
  - 初回の iframe を作る前は、読み進めると開く教材の ID を切り替える。
  - iframe を作った後に枠と接続できており、実行環境の起動を始める前は、読み進めると枠の URL をその節の教材に切り替える。
  - iframe を作った後に `ready` が届かないときやバージョンが合わないときは、起動前と確認できないため、読み進めによる枠 URL の自動切り替えを止める。
  - 起動を始めた時点から自動の切り替えを止め、起動に失敗した後も止めたままにする。訪問者が「「{名前}」のコードへ」または別教材の本文のボタンを押したときだけ、書き換えの保存を終えてから切り替える。
  - 切り替える前の保存に失敗したときは、切り替えずに理由を表示して読み上げ、書き換えを捨てて切り替えるかを確認する。
  - 未接続またはバージョン不一致で保存の状態を確認できないときに別教材へ手動で切り替える場合は、書き換えを捨てて切り替えるかを確認する。
- 記事から枠に `postMessage` で接続を要求する。使えるペインと使えない理由を枠から受け取り、バーのボタンに反映する。
  - 枠から `ready` が届かないとき、またはバージョンが合わないときは、記事のバーに面の開閉だけを残し、ペイン、「保存」、「実行」のボタンを出さずに枠のタブで操作させる。
  - 記事は送信元がプレイグラウンドの origin と対象の iframe の `contentWindow` に一致することを確認する。
  - メッセージの型とデータの検証には、枠と共通の [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) を使う。
  - ルートの ADR: [記事のバーと埋め込み枠で送信元を確認し、postMessage でペインを切り替える](../../docs/adr/article-bar-controls-embed-frame.md)
- バーは別の文書のペインを `aria-controls` で指せないため、`aria-pressed` を持つボタンを並べる。
  - 本文で押した保存のキーはブラウザに渡し、バーと操作の帯では枠に保存を要求する。
  - [枠の応答と接続時の配置](../playground/DesignDoc.md#記事との通信)はプレイグラウンドが決める。

### サイトのヘッダー

ヘッダーは、署名のロゴと、ナビの「記事」「プレイグラウンド」を 1 つのカプセル枠に並べる。  
右端には、ライトとダークを選ぶボタンを置く。  
どの画面幅（320px を含む）でもナビをメニューへ畳まず、縦に 40px を超えてスクロールしたときに透過ガラスの帯と下端 1px 罫線を出す。

- ADR: [全ページに署名ロゴとカプセル形ナビのヘッダーを置き、40px 超スクロールで透過ガラスの帯を出す](adr/site-header-with-sign-logo.md)

### /playground の一覧

一覧は、題の下に、サンプルを `@fukuemon/ui` の `LinkCard` で 1 つの並びに置く。  
カードは、サンプルの名前の題、何ができるかの 1 文の説明、使う技術の名前を持ち、全体が 1 つのリンクになる。  
技術は名前の文字だけで示し、ブランドのロゴは出さない。  
狭い画面は 1 列、`md:` から 2 列に並べる。  
画面ができていない実行環境（Go、シェル）のサンプルは、画面ができてから並べる。  
リンクは、コードの画面のパスに `project` のクエリを付けず、`runtimes` と `sample` のクエリで指す。  
コードの画面は、`sample` のサンプルを開き、訪問者のブラウザに保存した内容があれば、保存した内容で開く。

`play.fukuemon.dev` のツールへのリンクは、サイトの中のリンクとして扱い、同じタブで開いて内部のリンクの色にする。  
ホスト名を分けるのは、アプリごとに配信、ヘッダ、訪問者のデータの置き場を分けるためで、訪問者にとっては同じ運営者の 1 つのサイトだからである。

- ルートの ADR: [訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる](../../docs/adr/subdomains-and-workers.md)

## Constraints

### JavaScript なしで読めること

記事の一覧、記事、シリーズのページは、JavaScript を無効にしても、本文、埋め込んだコード、図、前後の記事へのリンクを読める。  
ブラウザで動く処理は、トップの庭の演出のように、読むことに要らない機能に限る。  
ヘッダーは、JavaScript が無効でも 2 項目が常時表示され、透過ガラスの帯と下端 1px 罫線が出る。  
スクリプトは、40px 超スクロール時の帯の表示切り替えと、幅 48rem 未満の下スクロール時の隠しと復帰だけを足す。  
island は、読むことに要らない機能にだけ使う。  
記事の一覧は `/articles` の 1 ページにし、今は絞り込みを持たない。  
分類（`postgres` など）は、今は絞り込まず、一覧に表示するだけにする。

- ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった立体の庭にプロフィールを置く](adr/sumi-gate-and-garden.md)

### 表示の設定

訪問者は、トップの設定の面で、アニメーションと 3D 表示（WebGL）を切り替えられる。  
設定の面はトップにだけ置き、ほかのページのヘッダーには置かない。  
設定はトップでしか使わないためである。  
選んだ設定はサイトの全てのページに当て、訪問者のブラウザの `localStorage` に保存する。  
面と歯車の置き方は、[トップの庭の Design Doc の「表示の設定の面」](../../docs/design/features/top-garden/DesignDoc.md#表示の設定の面) にある。

| 設定             | オフのとき                                                         | `localStorage` | `html` の属性 |
| ---------------- | ------------------------------------------------------------------ | -------------- | ------------- |
| アニメーション   | サイト全体で時間で進む動きを止める。庭のカメラは動かずに切り替わる | `fd-motion`    | `data-motion` |
| 3D 表示（WebGL） | トップで庭を出さず、同じ本文をふつうのページとして出す             | `fd-garden`    | `data-garden` |

- 値は `on` か `off` である。
  全てのページの `head` の inline script が、描く前に `localStorage` を読み、`html` の属性に書く。
- 保存していない設定は、OS で動きを減らす設定（`prefers-reduced-motion: reduce`）のときに `off`、ほかは `on` にする。
  - 動きを減らす設定の訪問者に、初めから庭を出さないためである（[sumi-gate-and-garden](adr/sumi-gate-and-garden.md)）。
- 保存した値は、OS の設定より先に使う。
  アニメーションを `on` にした訪問者には、OS で動きを減らす設定でも動きを出す。
- `localStorage` を読めない端末では、OS の設定から決め、切り替えた値は開いているページにだけ当てる。
  - この端末で OS が動きを減らす設定のときは、3D 表示（WebGL）をオンにできない。
    オンにすると読み込み直し、読み込み直したページでは OS の設定からオフに戻るためである。
- 設定の面では、トップの庭の季節と時間帯も選べる。

  | 設定   | 値                                             | `localStorage` | `html` の属性         |
  | ------ | ---------------------------------------------- | -------------- | --------------------- |
  | 季節   | `auto`、`spring`、`summer`、`autumn`、`winter` | `fd-season`    | `data-season-setting` |
  | 時間帯 | `auto`、`morning`、`day`、`evening`、`night`   | `fd-time`      | `data-time-setting`   |
  - `auto` は、端末の日付と時刻で決める。
    値を保存していないときと、保存した値が表にないときは、`auto` にする。
  - 庭の場面の季節と時間帯は、開発のビルドの URL の引数、選んだ値、端末の日付と時刻の順に優先して決める。

- プレイグラウンド（`play.fukuemon.dev`）は別の origin なので、表の設定を共有しない。
  OS の設定に従う。

### ライトとダーク

訪問者は、全ページのヘッダーのボタンで「自動」「ライト」「ダーク」を選べる。  
値は `localStorage` の `fd-theme` に保存し、`html` の `data-theme` で色を切り替える。  
処理は [デザインシステム（packages/ui）](../../packages/ui/DesignDoc.md) が持つ。

- 「自動」は端末の設定に従う。JavaScript が無効のときは、ボタンを出さず、端末の設定に従う。
- ハイコントラストのときは、値は保存し、画面の色は端末の設定を優先する。
- プレイグラウンドの一覧のリンクと、記事の埋め込み枠の URL には、選んだ値を `theme` で付ける。
  コードの実行環境が値を受け取るまでは、実行環境は端末の設定に従う。
- ボタンはメニューを持つので React の island にする。全ページが React の実行のコードを読み込む。
- ルートの ADR: [ライトとダークの値を origin ごとに保存し、別の origin へは URL の theme で渡す](../../docs/adr/theme-passed-by-url.md)

### 動きの規則の例外

サイト全体の動きの規則は [全体の Design Doc の「動き」](../../docs/design/DesignDoc.md#動き) にある。  
位置を動かさない規則と、動きのために配る JavaScript を 0 バイトにする規則の例外は、次のトップの庭、背景の霞、幅 48rem 未満のサイトヘッダーの隠しだけにする。

**トップの庭は、位置を動かさない規則と、配る JavaScript を 0 バイトにする規則の例外にする**。  
庭は 2 回目以降の訪問にも出すので、例外は最初の訪問に限らない。  
3D 表示の設定がオフのときは、庭を出さず、同じ本文をふつうのページとして出す。

- three を配る。場面のバンドルは別のファイルにし、庭を出すときだけ読み込む。
- カメラが動く。最初の訪問で門をくぐるときと、文から文へ移るときに動く。
- パーティクル（桜の花びら、蛍、紅葉、雪）が動き続ける。表示の設定で、アニメーションをオフにして止める。
- 最初の訪問だけに、約 10 秒のイントロを出す。イントロは画面の全体を使い、ほかの内容と並ばない。「スキップ」のボタンと Esc と Tab で、動かさずに最後の状態にする。

イントロとパーティクルは、5 秒以内に止める規則の例外にする。  
イントロは、画面の全体を使ってほかの内容と並ばず、「スキップ」のボタンで止められるためである。  
パーティクルは、表示の設定で止められるためである。

ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった立体の庭にプロフィールを置く](adr/sumi-gate-and-garden.md)

**庭を出さないときのトップと、記事の一覧とプレイグラウンドの一覧の背景の霞は、位置を動かさない規則と、5 秒以内に止める規則の例外にする**。

- 紙の色の霞の 3 つの要素が、薄墨の絵の上を 48 秒と 64 秒で左右に往復する。霞は本文の後ろにあり、本文と罫の位置は動かない。
- CSS のアニメーションだけで動かし、動きのための JavaScript は配らない。
- `html` の `data-motion` が `on` のときだけ動かす。表示の設定でアニメーションをオフにしたとき、表示の設定を保存せずに OS で動きを減らす設定にしているとき、JavaScript が動かない環境では、止まった絵になる。
- 止める手段は、トップの庭のパーティクルと同じく、表示の設定のアニメーションのスイッチにする。背景に止めるボタンは足さない。

ADR: [庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く](adr/ink-background-as-css-mask.md)  
背景の要素と配信は [トップの庭の Design Doc の「庭を出さないときの背景」](../../docs/design/features/top-garden/DesignDoc.md#庭を出さないときの背景) にある。

**幅 48rem 未満のサイトヘッダーの隠しは、位置を動かさない規則と、配る JavaScript を 0 バイトにする規則の例外にする**。

- 対象は幅 48rem 未満の通常ページとし、縦に 40px を超えて下へスクロールしたときだけヘッダーを画面上端の外へ隠し、上スクロールまたは 40px 未満への復帰で再表示する。
- スクロール監視のスクリプト（`SiteHeader.astro`）を全ページへ配る。画面コードに設定ごとの条件を書かない原則（`MOTION-REDUCE`）の例外として、スクリプト内に `isMotionReduced` を残し、動きを減らす設定時は `data-hidden` 属性自体を付けない。
- 止める手段は、表示の設定のアニメーションのスイッチまたは OS の動きを減らす設定とする。動きを減らす設定時は隠さず上端に固定する。
- ヘッダー内に `:focus-visible` があるときは隠さない条件とし、隠れた状態で `:focus-visible` が入ったときは遷移時間なしで即座に戻す。

ADR: [全ページに署名ロゴとカプセル形ナビのヘッダーを置き、40px 超スクロールで透過ガラスの帯を出す](adr/site-header-with-sign-logo.md)

## Open Questions

### 未実装

- 記事のバー、下から引き上げる面、節のコード切り替え、`postMessage` による枠との通信（[記事と埋め込み枠](#記事と埋め込み枠)）
