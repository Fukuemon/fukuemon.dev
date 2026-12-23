---
type: feature-design
title: トップの水墨の門と立体の庭
description: トップの水墨の門と立体の庭の目的、範囲、5 つの兄弟機能への分割構成と import の向き、head のスクリプトから場面のバンドルまでの流れ、表示の設定の面、コードに出ない制約
status: draft
governs:
  - apps/web/src/features/ink-gate/
  - apps/web/src/features/garden-scene/
  - apps/web/src/features/garden-stage/
  - apps/web/src/features/profile/
  - apps/web/src/features/site-settings/
verified_commit: unverified
---

# トップの水墨の門と立体の庭

## Purpose

トップ（`/`）の最初の訪問では、署名と水墨の門を筆の順に描き、色を差して立体の庭に移す。  
カメラが門をくぐって、プロフィールの場所まで続けて進む。  
2 回目以降の訪問では、門の内側の庭をイントロなしで出す。  
どちらの訪問でも、プロフィール、経歴、ポートフォリオのセクションをページの本文として縦に並べる。  
スクロールの位置に合わせて、後ろに固定した庭のカメラを進める。  
動きの規則の例外と、表示の設定のキーと値は [サイト（apps/web）の Design Doc](../../../../apps/web/DesignDoc.md#動きの規則の例外) にある。

- ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった後は、縦のスクロールで進む立体の庭の前にプロフィールを出す](../../../../apps/web/adr/sumi-gate-and-garden.md)
- ADR: [トップの庭の絵を、訪問者の端末の日付と時刻で、季節と時間帯ごとに変える](../../../../apps/web/adr/garden-by-season-and-time.md)

## Scope

持つもの。

- 墨の絵と署名の SVG を作るコード
- トップの `head` で、季節、時間帯、庭とイントロを出すかを決めるスクリプト
- three で庭を描く場面のバンドル
- プロフィールの HTML
- トップの表示の設定の面と歯車のボタン（`SiteSettingsPopover.astro`、`SiteSettingsButton.container.tsx`）

持たないもの。

- 背景の薄墨の絵の表示。`apps/web/src/shared/ink-background/` が持つ。絵を作るコード（`ink-gate` の `ink-background.logic.ts`）は、この文書が持つ。
- 版画風の図柄と、それを描く `ArtBand`。[挿絵の Design Doc](../../../../packages/ui/src/art/DesignDoc.md) が持つ。
- 紙と墨の色のトークン。[デザインシステム（packages/ui）の Design Doc](../../../../packages/ui/DesignDoc.md) が持つ。
- プロフィールの値。`apps/web/src/features/profile/profile.logic.ts` が持つ。

## Structure and Flow

トップの水墨の門と立体の庭のコードは、子ディレクトリを持たない 5 つの兄弟機能（`ink-gate/`、`garden-scene/`、`garden-stage/`、`profile/`、`site-settings/`）に分ける。

- 組み立ての場所である `pages/index.astro` が 5 つの機能を組み合わせ、`garden-scene` と `ink-gate` の `?worker&url` を `garden-stage` へ props で渡す。機能どうしの参照は 0 件にする。
- 2 つ以上の機能が使う座標（`layout.ts`）、イントロの時刻（`intro-timing.ts`）、季節と時間帯の判定（`season.ts`）は、例外なく `apps/web/src/domain/` に置く。
- 2 つ以上の機能が使い、業務の知識を持たない乱数（`rng.ts`）は `apps/web/src/shared/lib/` に置く。
- 署名と表示の設定の値の読み書きは、`apps/web/src/shared/` から import する。

次の図は、5 つの機能が動く場所と、許可する import の向きと、場面がプロフィールの文の位置を読む操作を示す。

```mermaid
flowchart TD
    index["pages/index.astro（組み立ての場所）"]
    subgraph build ["ビルドのとき（Node）。墨の絵と署名のファイルだけはブラウザで動く"]
        ink["features/ink-gate/<br/>墨の絵と署名の SVG を作るコード、墨の絵と署名のファイル"]
    end
    subgraph head ["トップの head（ブラウザ）"]
        stage["features/garden-stage/<br/>季節、時間帯、庭とイントロを出すか"]
    end
    subgraph bundle ["場面のバンドル（ブラウザ）"]
        scene["features/garden-scene/<br/>three の庭、文字の後ろの余白、庭の中のボタン"]
    end
    profile["features/profile/<br/>プロフィールの HTML と値"]
    settings["features/site-settings/<br/>表示の設定の面と歯車のボタン"]
    domain["domain/<br/>配置、イントロの時刻、季節と時間帯の判定"]
    sharedlib["shared/lib/<br/>乱数"]
    shared["shared/<br/>署名、表示の設定の値の読み書き、帯のスタイル"]
    index --> ink
    index -->|"墨の絵と場面のバンドルの URL（?worker&url）"| stage
    index --> scene
    index --> profile
    index --> settings
    ink --> domain
    ink --> sharedlib
    ink --> shared
    scene --> domain
    scene --> sharedlib
    scene --> shared
    stage --> domain
    stage --> shared
    settings --> shared
    domain --> sharedlib
    scene -. "文の位置を読む（DOM）" .-> profile
```

### head のスクリプト

全てのページの `head` が表示の設定を `html` の属性に書いた後に、トップの `head` のスクリプトが動く。  
このスクリプトは、季節と時間帯を属性に書き、庭とイントロを出すかを class に書く。  
庭を出すときだけ場面のバンドルを読み込み、イントロを出すときだけ墨の絵と署名のファイルを並べて読み込む。  
バンドルの読み込みに失敗したときと、6 秒たっても場面が準備できないときは、このスクリプトが `stage-on` と `intro` を外し、ふつうのページに戻す。

### 場面のバンドル

場面のバンドルは庭を組み立て、描き始めた後の状態を `html` の class に書く。  
最初の訪問では、イントロの段階を進める。  
WebGL を使えないとき、描く途中で例外が起きたとき、WebGL のコンテキストが失われたときは、場面のバンドルが `stage-on` と `intro` を外す。  
墨の絵と署名のファイルが届かないときは、head のスクリプトが class `ink-failed` を書き、場面のバンドルが庭を止めてふつうのページに戻す。  
ふつうのページに戻すときは、読んでいた文が画面に残るように、スクロールの位置を合わせる。  
イントロの各段階の時刻は、`domain/` の `intro-timing.ts` と、次の `<style>` に置く。

- `ink-gate` の `InkGate.astro`
- `garden-scene` の `GardenStage.astro`、`GardenMist.astro`、`GardenNav.astro`

庭の中のボタンの並びは `garden-scene` の `GardenNav.astro` にある。

### 本文のスクロールと庭のカメラ

プロフィールの HTML はページの中に置いたままにする。  
場面のバンドルは文の位置とスクロールの位置を読んで、カメラの位置を決める。  
文字の後ろには、紙の色のにじみを canvas で描き、庭を薄くして文を読めるようにする。

- 上下のキー、Space、Page Down などのスクロールは、ブラウザの標準の動きに任せる。
  場所を移るための専用のキー操作は持たない。
- プロフィール、経歴、ポートフォリオの場所へ移るボタンを、どの画面幅でも画面の下の帯に置く。
  - ボタンで移ったときだけ、移った先の名前を読み上げに知らせる。スクロールでは知らせない。
  - ボタンをキーボードで押したときは、移った先の見出しへフォーカスを移す。
- Tab でフォーカスした文が見える位置までブラウザがスクロールし、カメラが続く。
- カメラは、スクロールとボタンでの移動とイントロだけで動かし、ポインタの位置では動かさない。
- アニメーションがオフのときは、カメラの途中の動きを見せずに、読んでいる文に最も近い場所の絵に切り替える。
  イントロと、舞うパーティクルは出さない。
- 記事から戻ったときは、前に読んでいた位置を表示する。

### イントロの表示と終わり方

イントロの間は、署名の下に、名前と肩書きを文字で表示する。  
門をくぐったカメラが止まらずにプロフィールの場所まで進むと、本文を出してイントロを終える。  
途中で「スキップ」のボタン、Esc、Tab、スクロールのどれかの操作があったときは、イントロを終えてプロフィールを表示する。

### 庭を出さないときの背景

`ink-gate` の `ink-background.logic.ts` は、イントロの墨の絵の SVG から、色を持たない背景の SVG を作る。  
庭を出さないときのトップと、記事の一覧とプレイグラウンドの一覧は、`shared/ink-background/` の表示のコンポーネントで、この SVG を CSS の mask として画面全体に敷く。  
ハイコントラスト（`forced-colors: active`）では、背景を出さない。  
背景の絵は装飾であるためである。  
シリーズのページと 404 のページには出さない。  
ヘッダーから移る先のページではないためである。  
ADR: [庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く](../../../../apps/web/adr/ink-background-as-css-mask.md)

### 表示の設定の面

設定の面には React を配らない。  
`Switch` と `IconButton` を静的な HTML に描き、`SiteSettingsPopover.astro` の小さな script で動かす。  
面は HTML の `popover` にする。  
Esc と面の外のクリックで閉じ、閉じたら歯車にフォーカスを戻す。  
設定のキーと値は [サイト（apps/web）の Design Doc の「表示の設定」](../../../../apps/web/DesignDoc.md#表示の設定) にある。

- この script はトップに配るが、「動きのために配る JavaScript は 0 バイト」の対象にしない。
  動きを付けるためでなく、動きを止める設定を切り替えるための script であるため。
- 歯車はトップの最後のフッターの右端に置く。
  フッターはヘッダーと同じ太さの罫で本文と区切る。
  庭を出している間は、フッターの罫と背景を隠し、歯車だけを画面の右下に固定する。
  置き場は `garden-scene` の `GardenStage.astro` にある。
- 庭を出している間は、場所を移るボタンの帯の右に歯車の場所を空ける。
  幅 375px の画面でも帯と歯車を重ねず、帯のボタンと歯車をどちらも 44px 四方以上で押せるようにする。
- キーボードのフォーカスは、ヘッダー、本文、場所を移るボタンの帯、歯車の順に進める。
- 面は画面の下の帯より手前に表示し、帯に隠さない。
- 面はフッターの外に置く。
  トップの庭がフッターに掛ける霞の色を、面に引き継がないため。
- 面は、開くときに歯車の上に、右端を歯車にそろえて置く。
  歯車は画面の下端の近くにあるため。
- 面には、季節と時間帯のそれぞれに、自動を含む 5 つのボタンを 1 つの帯（`role="group"` のボタンのグループ）に並べ、押したボタンを `aria-pressed` で示す。
  - 帯は `band` のボタングループで描き、5 つのボタンを同じ幅で 1 行に並べる（[packages/ui の radius-shadow-and-stitch](../../../../packages/ui/adr/radius-shadow-and-stitch.md)）。
- 庭を出しているトップで季節か時間帯を選ぶと、ページを読み込み直す。
  場面は組み立てるときに季節と時間帯を決めるため。
  - 今の値と同じボタンを押したときは、読み込み直さない。
  - `localStorage` を読めない端末では、季節と時間帯を選べない。
    庭を出しているトップで選ぶと読み込み直し、読み込み直したページでは `auto` に戻るため。
- 面には、トップのイントロをもう一度見るボタンも置く。
  押すと、URL に引数 `intro` を付けてトップを開く。
  - アニメーションか庭の表示がオフの間は、ボタンを無効にする。
    イントロは、庭を出していて、アニメーションがオンのときだけ流せるため。

## Constraints

- 5 つの兄弟機能は互いを import しない。`fvsa-rule.mjs` の検査が止める。
  - `garden-scene` と `ink-gate` のバンドルの URL は、組み立ての場所の `pages/index.astro` が `?worker&url` で読み、`garden-stage` へ props で渡す。
- `garden-stage` の `stage.adapter.ts` の関数は文字列にして `head` に埋め込むため、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを出すときだけ読み込む。SVG と場面のバンドルの gzip のサイズには上限を置く。
  - ADR: [墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む](../../../../apps/web/adr/ink-gate-svg-on-first-visit.md)
- `localStorage` を読めないか書けない端末では、最初の訪問かを判定できないので、イントロを出さずに庭だけを出す。
- 場面の組み立ては同期の処理でメインスレッドを占め、その間はタイマーが動かない。6 秒の判定は、組み立てを終えてから行う。
- 庭を出すかは描く前の `head` のスクリプトが決めるので、庭を出していないトップで庭の表示をオンにしたときは、ページを読み込み直す。
- 庭と文字の色は時間帯だけで決め、ライトとダークのテーマでは変えない。
- 本文は、庭を出すときも出さないときも、同じ HTML を同じ順で読ませる。本文を別の要素へ移さず、立体の場面にも載せない。
- フォーカスした要素が、固定したヘッダーとボタンの帯に隠れないように、ページに `scroll-padding` を付ける。
- イントロの間は、本文が出るまで、本文のリンクと経歴の開閉にフォーカスを移さない。
- ハイコントラスト（`forced-colors: active`）では、庭の canvas を出さず、文の後ろをシステムの色にする。
- 場面の色の値は `garden-scene` の `scene-colors.logic.ts` の 1 か所にだけ書く。
- E2E の `data-testid` と画面仕様書の画面 ID の `top-garden` は維持する。

## Open Questions

- 画面の上端と下端の霞（`GardenMist.astro`）を残すか: ヘッダーの文字の読みやすさに関わるため、色、書体、面のトークンを決めるときに合わせて決める。
