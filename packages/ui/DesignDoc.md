---
type: feature-design
title: デザインシステム（packages/ui）
description: トークンとコンポーネントのパッケージの目的、範囲、トークンの層とコードの色の生成の流れ、コンポーネントの置き場、フォーカスの表示と動きの制約、コードと HTTP の流れとコンソールの色
status: stable
governs:
  - packages/ui/
verified_commit: 03fcfcd6f3592d3cb9b8db7ef23c6ec3713acb61
---

# デザインシステム（packages/ui）

## Purpose

`packages/ui`（`@fukuemon/ui`）は、fukuemon.dev の画面が使うトークンとコンポーネントを持つ。  
記事の画面と、コードを動かす画面（エディタ、ファイルツリー、ターミナル、プレビュー、HTTP の流れ）を、同じトークンとコンポーネントで構成する。  
値は fukuemon.dev が決め、アクセシビリティ、タイポグラフィ、配色、レイアウトの指標と参考にデジタル庁デザインシステム（DADS）を使う。  
トークンの層とコンポーネントの分け方は、運営者が保守するほかのリポジトリの `packages/ui` と同じ形にする。

画面とコンポーネントのコードを書くときの規則は [DESIGN.md](DESIGN.md) と [design/](design/) の 3 つの文書にあり、DADS から外れる点と理由は外れる規則の隣にある。  
この文書には、パッケージの構成と、規則の文書が指す判断を書く。  
全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) にある。

- 出典: [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
- ADR: [components-and-catalog](adr/components-and-catalog.md)

## Scope

対象。

- プリミティブトークンとセマンティックトークンの 2 層と、ライト・ダークのテーマ
- コードの色（記事のコードブロック、エディタ、ターミナル）と、HTTP の流れおよびコンソールのログレベルへの色の当て方
- ドメインを持たない Base と Case のコンポーネント
- Storybook のカタログと、デザインシステムの文書（`DESIGN.md` と `design/` の 3 つの文書）

対象外。

- Domain コンポーネント。サイトのバーと記事一覧の行は `apps/web` の `features/<機能>/` に、プレイグラウンドの画面配置は `apps/playground/src/` の関心ごとのディレクトリに置く。
- エディタとターミナルのエンジン（CodeMirror、xterm.js など）の選択と結合。`apps/playground` で扱い、`packages/ui` では枠とテーマだけを扱う。
- 記事の Markdown の描画と、Mermaid の図の SVG への変換。`apps/web` で扱う。
- 縦組み。
- トップの立体の庭の場面の色。
  - 時間帯ごとに 20 個を超える色を使い、場面のほかでは使わないため、トークンにしない。値は `apps/web/src/features/garden-scene/ink/scene-colors.logic.ts` だけに書く。
  - 例外は、イントロで色が差した後の「スキップ」ボタンの面、文字とフォーカスの輪、枠の色。この「スキップ」ボタンのための 6 つを `garden-` で始まる 6 つのトークンにし、どれもコントラストチェックで確認する。

## Structure and Flow

| パス                                      | 内容                                                                                                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tokens/`                             | 3 つの層の CSS、書体の読み込み、生成したコードテーマ                                                                                                |
| `src/base/`、`src/case/`、`src/patterns/` | コンポーネント、story、テスト。`src/patterns/` はパターンを置くときに作成する                                                                       |
| `src/platform/`                           | React に依存しないブラウザの判定と設定の関数。サブパス export（`@fukuemon/ui/ios-viewport`）で配る                                                  |
| `src/sign/`                               | 署名の SVG（`sign.svg`）、変換関数（`signSvg`）、ライセンス表記（`OFL.txt`）。サブパス export（`@fukuemon/ui/sign`、`@fukuemon/ui/sign.svg`）で配る |
| `.storybook/`                             | Storybook の設定                                                                                                                                    |
| `scripts/`（ルート）                      | トークンの CSS とコードテーマの生成、コントラスト・色の値・CSS Modules のチェック                                                                   |

`apps/web` と `apps/playground` は `@fukuemon/ui` を `workspace:*` で読み込み、ビルドせずに TypeScript のまま使う。  
チェックコマンドは [README](README.md#tests-and-checks) にある。

### トークンの層

画面とコンポーネントでは、セマンティックトークン（`var(--app-…)`）だけを書く。

| 層                     | ファイル                                                                          | 内容                                                                 |
| ---------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| プリミティブトークン   | `src/tokens/base.tokens.json`                                                     | fukuemon.dev の値。色の階調、書体、文字の大きさ、行高                |
| セマンティックトークン | `src/tokens/app.tokens.json`、`src/tokens/app-dark.tokens.json`                   | 役割の名前。プリミティブトークンを参照し、テーマごとに参照先を替える |
| 生成した CSS           | `src/tokens/app.gen.css`（生成物）、`src/tokens/app-dark.css`（手書きの割り当て） | `--base-…`、`--app-…`、`--app-dark-…` の変数と、ダークの切り替え     |

- ADR: [tokens-of-fukuemon-dev](adr/tokens-of-fukuemon-dev.md)

ライトとダークのテーマは、セマンティックトークンの参照先を替えて作る。  
`app-dark.css` が、OS の設定がダークのときと `[data-theme="dark"]` のときに、`--app-…` へ `--app-dark-…` を割り当てる。  
コントラストチェックは、このブロックごとに読み取る。  
`[data-theme="light"]` のときは `color-scheme` を `light` にし、OS がダークでもスクロールバーとフォームをライトにする。  
訪問者が選択した値の保存、検証、適用は `src/platform/color-theme.ts` で扱い、サイトとプレイグラウンドが使う。  
強制色（`forced-colors: active`）の間は `data-theme` を書かず、選択した値は `data-theme-setting` と保存した値に持つ。

- ルートの ADR: [theme-passed-by-url](../../docs/adr/theme-passed-by-url.md)

コードの色は、生成スクリプト（`scripts/build-code-theme.mjs`）がセマンティックトークンをテーマごとに色の値まで解決し、`src/tokens/code-theme.gen.json` に書き出す。  
`src/tokens/code-theme.ts` の `toVsCodeTheme` がこの JSON から VS Code 形式のテーマを生成し、Expressive Code と Shiki が読み込む。  
CSS 変数を読める描画（CodeMirror のクラスで当てる色）では、CSS 変数を直接使う。

- ADR: [code-colors-from-tokens](adr/code-colors-from-tokens.md)

### コンポーネントの分類と配置先

コンポーネントは BCD Design で分類し、名前はドメイン、場面、基本の語の順に並べる。  
`packages/ui` には Base（`src/base/<名前>/`）と Case（`src/case/<名前>/`）だけを置く。  
パターンは、コンポーネントの組み合わせが 2 つ以上の画面に出たときに `src/patterns/` に置く。

- 出典: [BCD Design によるコンポーネントの分類](https://qiita.com/misuken/items/19f9f603ab165e228fe1)

コンポーネントは React で書く。  
クラスは clsx だけで組み、shadcn、Base UI、class-variance-authority、tailwind-merge は使わない。  
Astro のページは `client:*` を付けずに React コンポーネントを置き、静的な HTML として描画する。  
操作に JavaScript が必要なコンポーネントだけを、island として `client:*` で読み込む。

DADS に同じ役割のコンポーネントがある Base は、それを元にする。  
元にするのは、ボタン、リンク、タブ、モーダルダイアログ、メニューリスト、インプットテキスト、テーブル、ラベル、ノティフィケーションバナー、アコーディオン、チェックボックス、プログレスインジケーター、パンくずリスト。  
DADS にない `Switch`、`TreeView`、`SplitPane` は、WAI-ARIA Authoring Practices Guide のパターンに従う。  
`HelpButton`、`PageLoading`、`FileIcon`、`Select`、`ArtBand` は DADS を元にしない。

- 出典: [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/patterns/)

### カタログ

カタログは `packages/ui` の Storybook にし、ドキュメントサイトの `catalog/` に並べて `docs.fukuemon.dev/catalog/` で公開する。

- apps/docs-site の ADR: [zensical-with-catalog](../../apps/docs-site/adr/zensical-with-catalog.md)

ページ構成と載せてよいものは [カタログの文書](design/catalog.md) にある。  
MDX ページと、ページに iframe で埋め込んだ story は、ツールバーで選択したテーマで描画する。  
Storybook の Docs ページは固定の色で描画され、iframe の story はツールバーのテーマを受け取らないため。

## Constraints

### 書体、色、影、コンポーネントの形

- 等幅の和文は M PLUS 1 Code ではなく BIZ UDGothic にする。見出しの字に絞ったときのファイルサイズが小さく（400 字で約 70 KB と約 150 KB）、Fontsource に静的なウェイトがあるため。
  - Zen Old Mincho と BIZ UDGothic は、その書体を当てる要素で使う字を 1 つも含まない分割の `@font-face` を、apps/web のビルドで CSS から削除する。レンダリングを妨げる CSS の転送量が減る。
  - apps/web のビルドは、BIZ UDGothic の `@font-face` をレンダリングを妨げる CSS から別の CSS へ移し、ページの読み込み後に追加する。JavaScript が無効のときは `noscript` の `<link>` で読み込む。
  - BIZ UDGothic のファイルは作り直さない。下のルートの ADR が、等幅の和文は Fontsource の分割ファイルを self-host すると決めているため。
  - ルートの ADR: [system-font-for-body](../../docs/adr/system-font-for-body.md)
  - 和文の分割は preload しない。
  - 欧文の分割は、トップの HTML で見出し `h1#profile` を描く Zen Old Mincho 600 の latin の 1 つだけを preload する。トップの LCP 要素が先に Web フォントで描画されるようにするため。
- 状態の色のライトの値は、どれも和紙の背景（`surface`）の上で選ぶ。
- 通常の重なる面の影は、ぼかさずに右下へ 4px ずらす。ぼかした影はダークの面の上でほぼ見えないため。例外として、浮く操作の面と引き上がる面には透過ガラスのぼかした影と 1px の輪郭（`--app-shadow-floating`）を使う。
  - 影は重なる面と浮く面だけに付け、ボタンと入力欄には付けない。
  - ADR: [radius-shadow-and-stitch](adr/radius-shadow-and-stitch.md)
- ヘッダーと本文の外枠は旧サイトの一覧の幅にそろえる。ヘッダーのロゴの左端と本文の左端は、余白を外枠の外側に置いてそろえる。
- 押せる領域を 44px に広げたリンク（`isLargeTarget`）は、下線と罫を中の文字の `<span>` に引く。高さ 44px の箱に罫を描くと、罫が下線から離れて箱の下端に出るため。
- `Button` の読み込み中は罫ではなく 3 つの点で示す。罫はボタンの中では「—」に見えるため。
- `Tabs` の Delete は表示を閉じる操作で、`TreeView` の Delete は削除の確認を開く操作。キーの意味はフォーカスのあるコンポーネントで決まる。
- コードを動かす画面の全ての領域が同じ処理を待つ間は、領域を `pending` にしてタイトルだけを表示し、`PageLoading` で中央に待機インジケーターを 1 つだけ表示する。同じ待ちの文が領域の数だけ並ぶと、何を待っているかが分かりにくくなるため。
  - `pending` の領域は、操作と、タイトルの下のバー（ファイルタブ、URL 欄）も表示しない。待ちの間にこれらへフォーカスすると、待ちが終わって領域が描き直されたときにフォーカスが失われるため。
- コードを動かす画面の領域の下にある状態のバーは 24px にする。

### フォーカスの表示

フォーカスの表示は、要素から 2px 離して引く墨（`focus`）の 2px の 1 重の輪にし、`src/tokens/focus.css` の `data-focus-ring` の 1 つの仕組みに置く。  
輪は要素の後ろの面の上に出るため、`focus` と面の組をコントラストチェックに入れる。  
DADS は、要素に接する黄色の輪と、その外の黒の枠の 2 重の表示を求める。  
運営者が、黄と黒は和の感じに合わないため墨の輪にすると決めた。  
1 重の輪は、輪と明るさの近い面の上では見えにくい。

- ADR: [sumi-focus-ring](adr/sumi-focus-ring.md)

トップの庭の上に出すサイトのロゴだけは、2 色の枠（`data-focus-ring="double"`）を使う。  
要素から 2px 離した 2px の輪のすぐ外に、`::after` の `box-shadow` で `--app-focus-halo` の色の線 2px を追加する。  
庭の絵の上では 1 色の輪が背景に紛れるため。  
`--app-focus-halo` を設定しない画面と、ハイコントラスト（`forced-colors: active`）では外側の線が出ず、1 重の輪になる。  
ほかのコンポーネントには、この例外を使わない。

- apps/web の ADR: [site-header-with-sign-logo](../../apps/web/adr/site-header-with-sign-logo.md)

コードを動かす画面の詰めたペインの中の行と `FileTree` の名前の欄は、同じ輪を要素の内側に 2px 入れて引く（`data-focus-ring="inset"`）。  
隙間なく並べた 24px の行では、外へ広がる輪が隣の行に掛かるため。  
ペインの全体を占めるスクロール領域は、領域を 1 つだけ直下に置く外側の要素に `data-focus-ring="frame"` を付け、その `::after` に同じ輪を重ねて引く。  
領域自身の輪は、中の行やバーの背景に隠れて欠け、領域の端で切れるため。

- コンソールは行の領域をフォーカスできなくし、輪を行の `data-focus-ring="inset"` で引く。
- ADR: [inset-focus-ring](adr/inset-focus-ring.md)

検索欄（`TextField` の `appearance="underline"`）は標準の輪を出さず、フォーカスすると緑（`primary`）の筆の線を左から 1 回引く。  
墨の下罫だけで組んだ欄を輪で囲むと、罫の版面が崩れるためである。  
運営者が、検索欄の和の感じを罫で出すと決めた。  
緑の筆の線は 3:1 を超えるが、フォーカス前の墨の罫との差は、色よりも太さ（1px の罫から 4px の筆の線）と印の色が担う。  
キーボード利用者の見つけやすさは、標準の輪より劣る。  
ほかのコンポーネントには、この例外を使わない。

### 動き

動きを付ける操作は、[トークンの文書](design/tokens.md#レイアウト区切り重なり動き) の「レイアウト、区切り、重なり、動き」の表の「使う場面」の列にある。  
止め方は、同じ文書と `DESIGN.md` の `MOTION-TOKEN` および `MOTION-REDUCE` にある。  
サイト全体の動きの規則（位置を動かさない、動きのために JavaScript を配らない、5 秒を超える動きを止める）は [全体の Design Doc の「動き」](../../docs/design/DesignDoc.md#動き) にある。  
トップの庭、背景の霞、サイトヘッダーの例外は [サイト（apps/web）の Design Doc の「動きの規則の例外」](../../apps/web/DesignDoc.md#動きの規則の例外) にある。

- 操作に応える動き（色、濃度、山形の回転）は 150ms 以下にする。
- 罫と筆の線を引く動きは 320ms 以下で 1 回にする。
  - ADR: [brush-line-motion](adr/brush-line-motion.md)
- 墨のにじみは 480ms 以下で消す。押した結果を待たせない装飾のため、操作に応える動きの長さの外に置く。
- 繰り返す動きは、処理中のインジケーター（`Button` の読み込み中、`Loading`、`PageLoading`）だけにする。
- スクロールに合わせた動き（`scroll-fade-end`）は、スクロール位置で濃さが決まり、時間は持たない。

#### 動きを付けない所

- 操作の結果（切り替えた中身、開いた面の中身）は、動きの終わりを待たずに表示する。動きは結果の上に重ねる。
- フォーカスの表示には動きを付けない。キーボード利用者が今いる場所をすぐに見つけられるため。検索欄の筆の線だけが例外。
- 入力した文字と誤りの文には動きを付けない。
- 位置と配置を動かさない。開閉で中身が出るときも高さを動かさない。

### コードの色

記事のコードブロック、エディタ、ターミナルは、セマンティックトークンのコードの種類から生成した同じテーマを使う。  
DADS はシンタックスハイライトの色を決めていない。

| トークン        | 当てる字句                                                             |
| --------------- | ---------------------------------------------------------------------- |
| `code-surface`  | コードの面                                                             |
| `code-text`     | 識別子、記号、ほかの種類に当たらない字句                               |
| `code-comment`  | コメント。斜体を重ねる                                                 |
| `code-keyword`  | 予約語、演算子のキーワード。太字を重ねる                               |
| `code-string`   | 文字列、正規表現                                                       |
| `code-number`   | 数値、真偽値、`null` のような定数                                      |
| `code-function` | 関数とメソッドの名前                                                   |
| `code-type`     | 型、クラス、HTML のタグ、JSON のキー                                   |
| `code-ansi-*`   | ターミナルの 16 色。赤、緑、黄、青、マゼンタ、シアン、灰の階調に当てる |

- 字句の種類を増やさない。種類を増やすと隣り合う色の差が小さくなり、見分けられなくなる。
- どのトークンも、`code-surface` と、コードを動かす画面のエディタおよびターミナルの面の `surface-pane` に対して 4.5:1 以上にする。コメントも本文と同じ基準にする。
- 字句のトークン（`code-text`〜`code-type`）は、エディタの差分の追加と変更の面（`diff-add-surface`、`diff-change-surface`）に対しても 4.5:1 以上にする。
- 色だけで種類を分けない。コメントの斜体とキーワードの太字を色に重ねる。
- エディタのアクティブ行はペインの面の上の hover の面（`surface-pane-subtle`）にし、選択範囲は `primary-surface` の薄い面にする。
- ダークのコードの面は背景より暗い墨にし、ページの面と分ける。
- ターミナルの bright の色は、ライトでは通常の色より暗い階調にする。ライトのコードの面の上で 4.5:1 を保つため。

### HTTP の流れの色

HTTP の流れの表示には、新しい色のトークンを作らず、状態の色と区別の色を当てる。

| 表示するもの                                         | 当てるトークン                                            |
| ---------------------------------------------------- | --------------------------------------------------------- |
| 1xx のレスポンス                                     | 状態の色を当てず、`StatusBadge` の `neutral` にする       |
| 2xx のレスポンス                                     | 成功                                                      |
| 3xx のレスポンス（リダイレクト）                     | 情報                                                      |
| 4xx のレスポンス                                     | 注意                                                      |
| 5xx のレスポンスと、届かなかったリクエスト           | エラー                                                    |
| 通信主体（ブラウザ、クライアント、認可サーバー、DB） | 区別の色。1 つの流れの中で、通信主体ごとに 1 色を固定する |

- 1 つの流れに出す通信主体は、区別の色の数と同じ 6 つまでにする。7 つ目の通信主体には 1 つ目と同じ色が当たり、色で見分けられなくなるため。
- 区別の色は、隣り合う番号の色相が OKLCH で 90° 以上離れる並びにする。最初の 3 つの色はどの 2 つも 90° 以上離れ、最初の 4 つの色はどの 2 つも 50° 以上離れる。3 つか 4 つの通信主体がやり取りする流れで、色でも見分けやすくするため。
  - 6 番と 1 番の組はこの条件の対象にしない。5 つ以上の通信主体の流れでは、黄土とオリーブの色相が近いため、色だけでは見分けにくい。
- ステータスコードと通信主体の名前は、色と一緒に文字で表示する。色を見分けられない訪問者も、どの通信主体の間の、どの結果の通信かを読み取れるようにするため。

### コンソールのログレベルの色

コンソールのログレベルにも、新しい色のトークンを作らず、状態の色を当てる。

| ログレベル | アイコンの形         | 当てるトークン                                                     |
| ---------- | -------------------- | ------------------------------------------------------------------ |
| `debug`    | 3 つの点             | アイコンは `text-secondary`。行の面は変えない                      |
| `log`      | なし（幅だけ空ける） | アイコンを描かない。行の面は変えない                               |
| `info`     | 円の中の i           | アイコンは情報。行の面は変えない                                   |
| `warn`     | 三角の中の !         | アイコンは注意。行の面を注意の薄い面にし、左に注意の罫を引く       |
| `error`    | 円の中の ×           | アイコンはエラー。行の面をエラーの薄い面にし、左にエラーの罫を引く |

- 値の文字はコードの字句の色を使わず `text` にする。コードの字句の色は、`code-surface` の上でだけ 4.5:1 を確認しているため。
- 時刻、出力元、`Error` を開いたときのスタックの行は `text-secondary` にする。`text-secondary` と、warn および error の行の面との組は、コントラストチェックで 4.5:1 を確認している。

## Open Questions

なし
