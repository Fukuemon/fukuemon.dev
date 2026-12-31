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

`fukuemon.dev` のトップ、記事一覧、記事、シリーズ、プレイグラウンド一覧のページを、ビルド時に静的な HTML として生成する。  
全体の構成、ホスト名、URL の構成は [全体の Design Doc](../../docs/design/DesignDoc.md) にある。

- ADR: [astro-without-starlight](adr/astro-without-starlight.md)

## Scope

対象。

- ページ、レイアウト、サイトのヘッダー、下のバー
- 原稿の読み込みと、`ContentRef` への正規化
- Markdown を HTML に変換する rehype プラグイン
- 記事に埋め込む実行環境のプロジェクト JSON と、`_headers` の出力
- 表示の設定の値の型と、読み書きの関数
- ライトとダークを選択するボタンと、コードの実行環境へのリンクに選択した値を付ける処理
- トップの水墨の門と立体の庭。詳細は [トップの庭の Design Doc](../../docs/design/features/top-garden/DesignDoc.md) にある。

対象外。

- トークンとコンポーネントの定義。[デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md) にある。
- 記事とシリーズの schema と関係グラフ。[Content Model の Design Doc](../../packages/content-model/DesignDoc.md) にある。
- プレイグラウンドのツール。`apps/playground` で扱う。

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
    ink-gate/            水墨の門と背景の薄墨の絵の生成
    garden-scene/        three で庭を描く場面のバンドルと、スクロールに合わせたカメラの制御
    garden-stage/        トップの head で季節、時間帯、庭とイントロの表示を決める処理
    profile/             プロフィールの HTML と、書いている人の情報
    site-settings/       トップの表示の設定の面と歯車のボタン
  infrastructure/        記事とシリーズの取得
  domain/                記事の一覧とつながりの計算、庭の座標、イントロの時刻、季節と時間帯の判定
  shared/                2 つ以上の機能かレイアウトが使う、業務の知識を持たない部品と処理
```

- `shared/` には、2 つ以上の機能かレイアウトが使うものを置く。サイトのヘッダー、下のバー（`bottom-bar/`）、背景の薄墨の絵、表示設定の読み書きと全ページ `head` のスクリプト、ボタングループの帯のスタイル（`band/`）が当たる。署名の SVG は `@fukuemon/ui`（`packages/ui/src/sign/`）で扱う。
- rehype プラグイン、フォントのサブセット、ビルド時の origin の解決と置き換え（`origins.ts`、`build-origins.ts`）は、`astro.config.ts` が使うため、`shared/` に置く。
- プレイグラウンドの origin は、記事の埋め込みと `/playground` の一覧の両方が使うため、`shared/` に置く。
- 業務の知識を持たない乱数は `shared/lib/` に置き、2 つ以上の機能から使う。`domain/` からも使ってよい。
- `pages/` と `layouts/` には業務の処理を置かず、データの取得には `infrastructure/` を、計算には `domain/` と機能をそれぞれ呼び出す。
- `pages/index.astro`（組み立ての場所）は、`ink-gate`、`garden-scene`、`garden-stage`、`profile`、`site-settings` の 5 つの機能を組み合わせる。`garden-scene` と `ink-gate` の `?worker&url` も `pages/index.astro` から `garden-stage` へ渡す。
- E2E の `data-testid` と画面仕様書の画面 ID の `top-garden` は維持する。
- `astro:content` に触れるのは、`content.config.ts` と、記事とシリーズを取得する `infrastructure/` だけにする。

- ADR: [content-loader-and-lib-content](adr/content-loader-and-lib-content.md)

### ビルドの出力

rehype プラグインのうち、次のものは Expressive Code より前に動き、フェンスを対象にする。

- `playground` のフェンスの位置に、`playground.json` の `open` が指すファイルをコードブロックとして出力する。
  - 次の埋め込みまでの本文に、直前の埋め込みの ID を対応させる。
  - ADR: [section-code-from-preceding-embed](adr/section-code-from-preceding-embed.md)
- Mermaid の記法で書いた図を、Pele で SVG に変換する。
  - ADR: [mermaid-with-pele](adr/mermaid-with-pele.md)

ビルドは、記事に埋め込む実行環境のプロジェクト JSON を `/playground-projects/<contentId>/<埋め込みの名前>.json` に出力する。  
コードの実行環境を埋め込むページの URL を出力の HTML から集め、cross-origin isolation のヘッダを返す規則を、出力の `_headers` に追加する。  
規則を作る関数は `src/features/playground-catalog/isolation-headers.adapter.ts` にある。

書体のサブセットが CSS を書き換えるため、全ての書体を処理した後に、書き換えた CSS のファイル名を中身の hash で 1 回だけ付け直す。  
`/_astro/` 配下は `immutable` で長く保存するため、中身が変わればファイル名も変える必要があり、途中で付け直すと後の書体の書き換えで中身とファイル名が合わなくなる。

CSS の名前を付け直した後に、トップの `index.html` の `</head>` の前へ `<link rel="preload" as="font" type="font/woff2" crossorigin>` を 1 つ入れる。  
URL は、トップの HTML が読む CSS と埋め込みの `<style>` の `@font-face` から取得する。  
`h1` を描く分割は、ファイル名の `zen-old-mincho-latin-600-normal` の部分で特定する。  
分割が 1 つに定まらない、分割のファイルが出力に無い、`</head>` が無いときは、ビルドを止める。  
`index.html` が無いときも、読み込みの失敗でビルドが止まる。

### 記事と埋め込み枠

「コード」ボタンまたは本文の「エディタで開く」ボタンを初めて押したときに iframe を生成し、それまでは開く教材の ID だけを切り替える。  
面の高さや位置を変えるときは、ページを読み込み直さないように、1 つの iframe を同じ位置に置いたまま CSS を変える。  
画面の挙動は [article-detail](../../docs/screens/articles/article-detail.md) にある。

- ルートの ADR: [cross-origin-isolation-scope](../../docs/adr/cross-origin-isolation-scope.md)
- 端末の「戻る」で面を閉じるために追加した履歴の項目は使い回すため、閉じた後の「戻る」は 1 回何も起こさない。
- 面を開いている間にサイトのヘッダーの高さを替える条件は、記事の面の埋め込み枠の要素（`[data-frame-slot]`）の大きさから決め、`html` の `data-article-row`（`low`、`low-narrow`）に持つ。
- 画面キーボードが出ているかの判定と面の位置は、`@fukuemon/ui/keyboard` の `keyboardInsets` で計算する。
  - 入力中に拡大したまま端末を回したときの幅の判定には `document.documentElement.clientWidth` を使い、`window` の `resize` でも判定し直す。
  - 端末を回す途中で直前の値を保つ間に、覆う高さが今の `innerHeight` から 120px を引いた値を超えるときは、面の高さが残るように `placedInsets` で置く値だけをそこまで抑え、下端だけを覆う値にする。
  - 置く値を抑えても、判定に使う直前の値は変えない。
- 記事は読んでいるセクションに対応する埋め込みの ID と、埋め込み枠が開いている教材の ID を照合する。
  - iframe を生成した後に `ready` が届かないときやバージョンが合わないときに自動切り替えを止めるのは、起動前かどうかを確認できないため。
- 記事から埋め込み枠に `postMessage` で `connect` を送り、`controlsPanes` に「幅が 48rem 未満か」を渡す。`load` のたびと 48rem をまたいだときに `connect` を送り直す。
  - 幅 48rem 未満では、`connect` の直後と、高さ 500px 未満かつ幅 48rem 未満の条件が変わったときに、要求の番号 `request` を付けた `place-actions`（`inFrame`）を埋め込み枠へ送る。
  - 幅 48rem 以上では、`ready` を受けたときに `place-close`（`inFrame: true`）を埋め込み枠へ送り、`ready` を受けた埋め込み枠に別の教材を読み込む前に `inFrame: false` を送る。
  - 接続した埋め込み枠へは、入力中の状態（`typing` と `hideFileTabs`）が変わったときと、入力中に `ready` を受けたときに `set-typing` を送る。キーボードを除く前の高さが 500px 未満のときは `hideFileTabs` を真にする。
  - 接続の後と、ウィンドウの高さが 500px の境界を越えたときに、記事の幅にかかわらず、ウィンドウの高さが 500px 未満かを `set-window-height`（`low`）で埋め込み枠へ送る。
  - 記事は iframe の URL に `theme` を付け、開いた後に選び直した値は `set-theme` で送る。
  - 記事は送信元がプレイグラウンドの origin と対象の iframe の `contentWindow` に一致することを確認する。
  - メッセージの型とデータの検証には、埋め込み枠と共通の [@fukuemon/playground-project](../../packages/playground-project/DesignDoc.md) を使う。
  - ルートの ADR: [article-bar-controls-embed-frame](../../docs/adr/article-bar-controls-embed-frame.md)
- バーのボタンの印の path は `@fukuemon/ui/pane-icons` で扱う。
- バーが `aria-pressed` を使うのは、別の文書のペインを `aria-controls` で指せないため。
- [埋め込み枠の応答と接続時の配置](../playground/DesignDoc.md#記事との通信)はプレイグラウンドが決める。

### サイトのヘッダー

ヘッダーは、署名ロゴと、ナビの「記事」「プレイグラウンド」を 1 つのカプセル枠に並べる。  
右端にはライトとダークを選択するボタンを置く。  
幅 48rem 未満の下のバーを表示するページでは、ナビを `nav` ごと非表示にし、ロゴと右端のボタンだけを置く。  
ナビを表示する画面では、どの画面幅（320px を含む）でもメニューへ畳まない。  
縦に 40px を超えてスクロールしたときに、透過ガラスの帯と下端 1px 罫線を表示する。

- ADR: [site-header-with-sign-logo](adr/site-header-with-sign-logo.md)

### 下のバー

幅 48rem 未満で、記事一覧、プレイグラウンド一覧、シリーズのページ、404 の画面の下に、透過ガラス（`glassSurfaceClassName({ shape: "pill" })`）のバーを固定表示する。  
表示するページは `SiteLayout` の `bottomBar` で選び、記事ページとトップには表示しない。  
項目はヘッダーと同じ `site-nav.ts` の「記事」「プレイグラウンド」を並べ、現在のページは `aria-current="page"` と薄い背景で示し、ハイコントラストでは 2px の `Highlight` の枠を付ける。  
シリーズのページと 404 では、どちらの項目にも印を付けない。  
幅 48rem 以上では表示せず、表示する画面ではスクロールしても隠さない。  
同じ向きに下へ 8px 以上スクロールし、現在位置が 40px 以上のときに高さ 48px、幅の上限 8.5rem（各項目 64×44px）のアイコンだけの形に縮む。  
上へ 8px 進む、先頭（40px 未満）か一番下に達する、バー内に `:focus-visible` が入る、または幅 48rem 以上になると元の形へ戻る。  
下の余白と `scroll-padding-block-end` は `4.875rem + env(safe-area-inset-bottom)` 確保する。

- ADR: [mobile-bottom-bar](adr/mobile-bottom-bar.md)

### /playground の一覧

一覧は、`h1`「プレイグラウンド」の下に、`h2`「コードを動かす」（件数は出さない）、説明文、`@fukuemon/ui` の `LinkRow` で並べたサンプルの行を置く。  
背景に薄墨の絵は表示しない。  
行は、リンクの色のサンプルの名前、何ができるかの 1 文の説明、使う技術の名前を持ち、全体が 1 つのリンクになる。  
技術は名前の文字だけで名前の右に示し、ブランドのロゴは表示しない。  
一覧の上端に 1px の罫を引き、幅 56.25rem 未満は 1 列、幅 56.25rem 以上は 2 列に並べる。  
画面ができていない実行環境（Go、シェル）のサンプルは、画面ができてから並べる。  
リンクは、コードの画面のパスに `project` のクエリを付けず、`runtimes` と `sample` のクエリで指す。  
コードの画面は、`sample` のサンプルを開き、訪問者のブラウザに保存した内容があれば、保存した内容で開く。

`play.fukuemon.dev` のツールへのリンクは、サイト内のリンクとして扱い、同じタブで開いて内部のリンクの色にする。  
ホスト名を分けるのは、アプリごとに配信、ヘッダ、訪問者のデータの置き場を分けるためで、訪問者にとっては同じ運営者の 1 つのサイトであるため。

- ルートの ADR: [subdomains-and-workers](../../docs/adr/subdomains-and-workers.md)

## Constraints

### JavaScript なしで読めること

記事一覧、記事、シリーズのページは、JavaScript を無効にしても、本文、埋め込んだコード、図、前後の記事へのリンクを読める。  
ブラウザで動く処理は、トップの庭の演出のように、読むことに不要な機能に限る。  
ヘッダーは、JavaScript が無効でも透過ガラスの帯と下端 1px 罫線が表示され、幅 48rem 未満の下のバーを表示するページ以外では 2 項目が表示される。  
幅 48rem 未満の下のバーを表示するページでは、ヘッダーの 2 項目は非表示になり、下のバーから記事一覧とプレイグラウンド一覧へ移動する。  
スクリプトは、40px 超スクロール時の帯の表示切り替え、幅 48rem 未満でのヘッダーの隠しと復帰、下のバーと庭の下のナビおよび歯車の形の切り替えを追加する。  
下のバーは移動に JavaScript を使わず、JavaScript が無効なら縮まずにリンクから記事一覧とプレイグラウンド一覧へ移動できる。  
island は、読むことに不要な機能にだけ使う。  
記事一覧の画面の挙動は [article-list](../../docs/screens/articles/article-list.md) にある。

- ADR: [sumi-gate-and-garden](adr/sumi-gate-and-garden.md)

### 表示の設定

訪問者は、トップの設定の面で、アニメーションと 3D 表示（WebGL）を切り替えられる。  
設定の面はトップにだけ置き、ほかのページのヘッダーには置かない。  
設定はトップでしか使わないため。  
選んだ設定はサイトの全てのページに適用し、訪問者のブラウザの `localStorage` に保存する。  
面と歯車の置き方は、[トップの庭の Design Doc の「表示の設定の面」](../../docs/design/features/top-garden/DesignDoc.md#表示の設定の面) にある。

| 設定             | オフのとき                                                                                             | `localStorage` | `html` の属性 |
| ---------------- | ------------------------------------------------------------------------------------------------------ | -------------- | ------------- |
| アニメーション   | サイト全体で時間とともに進む動きを止める。庭では、カメラの途中の動きを出さず、近い場所の絵に切り替える | `fd-motion`    | `data-motion` |
| 3D 表示（WebGL） | トップで庭を表示せず、同じ本文を通常のページとして表示する                                             | `fd-garden`    | `data-garden` |

- 値は `on` か `off` とする。
  全てのページの `head` の inline script が、描画前に `localStorage` を読み、`html` の属性に書く。
- 保存していない設定は、OS で動きを減らす設定（`prefers-reduced-motion: reduce`）のときに `off`、ほかは `on` にする。
  - 動きを減らす設定の訪問者に、初めから庭を表示しないため（[sumi-gate-and-garden](adr/sumi-gate-and-garden.md)）。
- 保存した値は、OS の設定より先に使う。
  アニメーションを `on` にした訪問者には、OS で動きを減らす設定でも動きを出す。
- `localStorage` を読めない端末では、OS の設定から決め、切り替えた値は開いているページにだけ適用する。
  - この端末で OS が動きを減らす設定のときは、3D 表示（WebGL）をオンにできない。
    オンにすると読み込み直し、読み込み直したページでは OS の設定からオフに戻るため。
- 設定の面では、トップの庭の季節と時間帯も選べる。

  | 設定   | 値                                             | `localStorage` | `html` の属性         |
  | ------ | ---------------------------------------------- | -------------- | --------------------- |
  | 季節   | `auto`、`spring`、`summer`、`autumn`、`winter` | `fd-season`    | `data-season-setting` |
  | 時間帯 | `auto`、`morning`、`day`、`evening`、`night`   | `fd-time`      | `data-time-setting`   |
  - `auto` は、端末の日付と時刻で決める。
    値を保存していないときと、保存した値が表にないときは、`auto` にする。
  - 庭の場面の季節と時間帯は、開発ビルドの URL の引数、選んだ値、端末の日付と時刻の順に優先して決める。

- プレイグラウンド（`play.fukuemon.dev`）は別の origin のため、表の設定を共有しない。
  OS の設定に従う。

### ライトとダーク

訪問者は全ページのヘッダーのボタンで「自動」「ライト」「ダーク」を選べる。  
値は `localStorage` の `fd-theme` に保存し、`html` の `data-theme` で色を切り替える。  
処理は [デザインシステム（packages/ui）](../../packages/ui/DesignDoc.md) で扱う。

- 「自動」は端末の設定に従う。
  JavaScript が無効のときは、ボタンを表示せず、端末の設定に従う。
- ハイコントラストのときは、値は保存し、画面の色は端末の設定を優先する。
  ハイコントラストの間は、庭の舞台を表示しない。
  庭を表示していないページでは、ハイコントラストを解くと、ヘッダーなどの色が選んだ値の色に戻る。
  庭の絵、文、帯が出る前（40px 以下）のヘッダーのロゴの色は時間帯だけで決まり、選んだ値では変わらない。
  庭を表示しているトップでも、フッター、移動の帯、メニュー、ヘッダーの帯、帯が出た後のロゴ、ナビ、明るさの切り替えボタンの面と文字の色は、選んだ値の色に従う。
- ボタンは押せるようになるまで場所を空けて隠し、読み上げとキーボードの対象にしない。
- プレイグラウンド一覧のリンクと、記事の埋め込み枠の URL には、選んだ値を `theme` で付ける。
  コードの実行環境は URL の `theme` を受け取り、描画の前に保存して適用する。
  URL の `theme` と保存した値がどちらも無いときと、値が「自動」のときは、端末の設定に従う。
  ハイコントラストのときも値は保存し、画面の色は端末の設定に従う。
- ボタンはメニューを持つため React の island にする。
  全ページが React を実行するコードを読み込む。
- ルートの ADR: [theme-passed-by-url](../../docs/adr/theme-passed-by-url.md)

### 動きの規則の例外

サイト全体の動きの規則は [全体の Design Doc の「動き」](../../docs/design/DesignDoc.md#動き) にある。  
位置を動かさない規則と、動きのために配る JavaScript を 0 バイトにする規則の例外は、次のトップの庭、背景の霞、幅 48rem 未満のサイトヘッダーの隠しと下のバー・庭の下のナビ・歯車の縮小だけにする。

**トップの庭は、位置を動かさない規則と、配る JavaScript を 0 バイトにする規則の例外にする**。  
庭は 2 回目以降の訪問にも表示するため、例外は最初の訪問に限らない。  
3D 表示の設定がオフのときは、庭を表示せず、同じ本文を通常のページとして表示する。

- three を配る。場面のバンドルは別のファイルにし、庭を表示するときだけ読み込む。
- カメラは、最初の訪問で門をくぐるときと、本文をスクロールする間と、ボタンで場所を移動するときに動く。
- パーティクル（桜の花びら、蛍、紅葉、雪）が動き続ける。表示の設定で、アニメーションをオフにして止める。
- 最初の訪問にだけ、約 10 秒のイントロを表示する。イントロは画面の全体を使い、ほかの内容と並ばない。「スキップ」ボタンと Esc と Tab とスクロールで、イントロを動かさずに最後の状態にする。
  本文が出た後に場所を移動する操作と、アニメーションをオフにする操作でもイントロを最後の状態にする。ハイコントラストではイントロを表示しない。イントロの状態と終わり方は [トップの庭の Design Doc の「イントロの表示と終わり方」](../../docs/design/features/top-garden/DesignDoc.md#イントロの表示と終わり方) にある。
- 鯉と、池と砂を押したときの波紋と輪の模様も、装飾として動き続ける例外とする。
  表示の設定でアニメーションをオフにすると、すべて静止して反応を止める。
- 鯉と砂のコードは別のファイルに分け、庭を表示した後に読み込む。

イントロ、パーティクル、および鯉と水・砂の反応は、5 秒以内に止める規則の例外にする。  
イントロは、画面の全体を使ってほかの内容と並ばず、「スキップ」ボタンで止められるため。  
パーティクル、鯉、および水と砂の反応は、表示の設定で止められるため。

ADR: [sumi-gate-and-garden](adr/sumi-gate-and-garden.md)

**庭を表示しないときのトップと、記事一覧の背景の霞は、位置を動かさない規則と、5 秒以内に止める規則の例外にする**。

- 紙の色の霞の 3 つの要素が、薄墨の絵の上を 48 秒と 64 秒で左右に往復する。霞は本文の後ろにあり、本文と罫の位置は動かない。
- CSS のアニメーションだけで動かし、動きのための JavaScript は配らない。
- `html` の `data-motion` が `on` のときだけ動かす。表示の設定でアニメーションをオフにしたとき、表示の設定を保存せずに OS で動きを減らす設定にしているとき、JavaScript が動かない環境では、止まった絵になる。
- 止める手段は、トップの庭のパーティクルと同じく、表示の設定のアニメーションのスイッチにする。背景に止めるボタンは追加しない。

ADR: [ink-background-as-css-mask](adr/ink-background-as-css-mask.md)  
背景の要素と配信は [トップの庭の Design Doc の「庭を出さないときの背景」](../../docs/design/features/top-garden/DesignDoc.md#庭を出さないときの背景) にある。

**幅 48rem 未満のサイトヘッダーの隠しと、下のバー・庭の下のナビ・歯車の縮小は、位置を動かさない規則と、配る JavaScript を 0 バイトにする規則の例外にする**。

- サイトヘッダーの隠しの対象は幅 48rem 未満の通常ページとし、同じ向きに下へ 8px 以上スクロールして現在位置が 40px を超えるとき画面上端の外へ隠し、上へ 8px スクロールするか 40px 未満への復帰で再表示する。
- 下のバー、庭の下のナビ、歯車の縮小の対象は幅 48rem 未満とし、同じ向きに下へ 8px 以上スクロールして現在位置が 40px 以上のとき寸法と文字の遷移でアイコンだけの形（歯車は 48px の円）に縮める。
  記事ページの下のバーは対象外とする。
  上へ 8px スクロールする、先頭（40px 未満）か一番下へ達する、帯かバーか歯車に `:focus-visible` が入る、幅 48rem 以上になる、または庭の移動ボタンを押すと元の形へ戻す。
  庭の移動ボタンを押して移動した分では縮めない。
  表示の設定の面を開いている間は、スクロールでもフォーカスでも形を変えない。
  表示の設定の面を閉じたときに現在位置で形を判定し直し、先頭（40px 未満）か一番下にある、下のバーか庭の下のナビか歯車にキーボードのフォーカスがある、または幅 48rem 以上のときは元の形へ戻す。
  それ以外は閉じる前の形のままで、閉じただけでは縮めない。
- スクロール監視のスクリプト（`SiteHeader.astro`）を全ページへ配り、ヘッダーの隠しと `html` の `data-bar-compact` による縮小を切り替える。
  画面コードに設定ごとの条件を書かない原則（`MOTION-REDUCE`）の例外として、スクリプト内に `isMotionReduced` を残し、動きを減らす設定時はヘッダーに `data-hidden` 属性自体を付けない。
- 止める手段は、表示の設定のアニメーションのスイッチまたは OS の動きを減らす設定とする。
  動きを減らす設定時は、ヘッダーは隠さず上端に固定し、下のバー、庭の下のナビ、歯車は途中の動きなしで形を切り替える。
- ヘッダー内に `:focus-visible` があるときは隠さない条件とし、隠れた状態で `:focus-visible` が入ったときは遷移時間なしで即座に戻す。
- ヘッダーのメニューを開いている間は隠さない。

ADR: [site-header-with-sign-logo](adr/site-header-with-sign-logo.md)  
ADR: [mobile-bottom-bar](adr/mobile-bottom-bar.md)

## Open Questions

なし
