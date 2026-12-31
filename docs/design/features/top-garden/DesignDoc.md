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

トップ（`/`）の最初の訪問では、署名と水墨の門を筆の順に描き、色を差して立体の庭へ切り替える。  
カメラが門をくぐって、プロフィールの場所まで続けて進む。  
2 回目以降の訪問では、門の内側の庭をイントロなしで表示する。  
ただし、「イントロをもう一度見る」を押したときは、ハイコントラストのときを除き、イントロを表示する。  
どちらの訪問でも、プロフィール、経歴、ポートフォリオのセクションをページの本文として縦に並べる。  
スクロールの位置に合わせて、後ろに固定した庭のカメラを進める。  
動きの規則の例外は [サイト（apps/web）の Design Doc の「動きの規則の例外」](../../../../apps/web/DesignDoc.md#動きの規則の例外) に、表示の設定のキーと値は [同じ文書の「表示の設定」](../../../../apps/web/DesignDoc.md#表示の設定) にある。

- ADR: [sumi-gate-and-garden](../../../../apps/web/adr/sumi-gate-and-garden.md)
- ADR: [garden-by-season-and-time](../../../../apps/web/adr/garden-by-season-and-time.md)

## Scope

対象。

- 墨の絵と署名の SVG を生成するコード
- トップの `head` で、季節、時間帯、庭とイントロを表示するかを決めるスクリプト
- three で庭を描く場面のバンドル
- プロフィールの HTML
- トップの表示の設定の面と歯車のボタン（`SiteSettingsPopover.astro`、`SiteSettingsButton.container.tsx`）

対象外。

- 背景の薄墨の絵の表示。`apps/web/src/shared/ink-background/` で扱う。絵を生成するコード（`ink-gate` の `ink-background.logic.ts`）は、この文書に書く。
- 版画風の図柄と、それを描く `ArtBand`。[挿絵の Design Doc](../../../../packages/ui/src/art/DesignDoc.md) にある。
- 紙と墨の色のトークン。[デザインシステム（packages/ui）の Design Doc](../../../../packages/ui/DesignDoc.md) にある。
- プロフィールの値。`apps/web/src/features/profile/profile.logic.ts` で扱う。
- 庭のペンギン（見送り）。

## Structure and Flow

トップの水墨の門と立体の庭のコードは、5 つの兄弟機能（`ink-gate/`、`garden-scene/`、`garden-stage/`、`profile/`、`site-settings/`）に分ける。  
5 つの機能のうち `garden-scene/` だけが子ディレクトリ `ink/`、`overlay/`、`minify/` を持ち、ほかの 4 つは持たない。

- 組み立ての場所である `pages/index.astro` が 5 つの機能を組み合わせ、機能どうしの参照は 0 件にする。
  `garden-scene` と `ink-gate` のバンドルの URL は `pages/index.astro` が `?worker&url` で読み込み、`garden-stage` へ props で渡す。
- 2 つ以上の機能が使う座標（`layout.ts`）、イントロの時刻（`intro-timing.ts`）、季節と時間帯の判定（`season.ts`）は、例外なく `apps/web/src/domain/` に置く。
- 2 つ以上の機能が使い、業務の知識を持たない乱数（`rng.ts`）は `apps/web/src/shared/lib/` に置く。
- 署名と表示の設定の値の読み書きは、`apps/web/src/shared/` から import する。

次の図は、5 つの機能の実行環境、許可する import の向き、場面がプロフィールの文の位置を読む操作を示す。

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
このスクリプトは、季節と時間帯を属性に書き、庭とイントロを表示するかを class に書く。  
庭を表示するときだけ場面のバンドルを読み込み、イントロを表示するときだけ墨の絵と署名のファイルを並列に読み込む。  
バンドルの読み込みに失敗したときと、6 秒たっても場面が準備できず、組み立ての途中でもないときは、このスクリプトが `stage-on` と `intro` を外し、通常のページに戻す。

### 場面のバンドル

場面のバンドルは庭を組み立て、描き始めた後の状態を `html` の class に書く。  
イントロを表示するときは、イントロの段階を進める。  
WebGL を使えないとき、描く途中で例外が起きたとき、WebGL のコンテキストが失われたときは、場面のバンドルが `stage-on` と `intro` を外す。  
場面の準備の途中で庭の表示をオフにしたときと、組み立てが失敗したときも、場面のバンドルが通常のページに戻す。  
墨の絵と署名のファイルが届かないときは、head のスクリプトが class `ink-failed` を書き、場面のバンドルが庭を止めて通常のページに戻す。  
場面を組み立て始めた後に通常のページに戻すときは、読んでいた文が画面に残るように、スクロールの位置を合わせる。  
ただし、場面のバンドルを読み込めないとき、墨の絵か署名の読み込みの失敗が場面の組み立ての前か後に届いたとき、6 秒で準備が間に合わないとき、WebGL を使えずに組み立てを始められないときは、位置を合わせない。  
イントロの各段階の時刻は、`domain/` の `intro-timing.ts` と、次の CSS に置く。

- `ink-gate` の `InkGate.astro` の `<style>`
- `garden-scene` の `garden-shared.css`、`GardenStage.module.css`、`overlay/GardenNav.module.css`

庭の中のボタンの並びは `garden-scene` の `overlay/GardenNav.astro` にある。

### 本文のスクロールと庭のカメラ

プロフィールの HTML はページの中に置いたままにする。  
場面のバンドルは文の位置とスクロールの位置を読んで、カメラの位置を決める。  
文字の後ろのにじみは、文を読めるようにするため canvas で描く。  
画面の挙動は [top-garden](../../../screens/site/top-garden.md) にある。

- 場所を移動するボタンを押してから本文が移るまでに通常のページへ戻すとき、移す処理で例外が出ても、通常のページに戻す処理は続ける。
- 場所の移動を中断したときの姿勢の差は、進み具合の追従と同じ速さで 0 に近づけ、差が残っている間は、動いている間として描画を止めない。
- 画面の幅が高さ以上のとき、プロフィールでは、桜の幹が余白で切れないように、カメラを少し右へ向ける。
- カメラが動いている間のコマの間隔の移動平均が 34ms を超えたときは、描画の画素の倍率を 0.8 倍、0.6 倍の順に下げ、ページを開き直すまで戻さない。
- 鯉と砂のファイルを読み込んだ後は、アニメーションがオンの間は舞う物が無い季節でも描画を止めない。
  カメラ、波紋、砂の輪がどれも動いていない間は約 30 コマ毎秒に抑え、どれかが動く間は毎コマ描く。
  アニメーションがオフでカメラが止まっている間は、描画と時刻の更新を止める。
- 場面の時刻は、アニメーションがオンで次のどれかに当てはまる間だけ進め、当てはまらない間は霞と葉の揺れを止める。
  - 舞う物がある
  - カメラが動いている
  - 鯉と砂のファイルを読み込んだ後で、進み具合が 1.35 を超えて池に近づく
    - 1.35 以下でも、画面の形によっては池が見える。
  - 波紋か砂の輪がある

### イントロの表示と終わり方

イントロの状態は次のとおり。

- 墨だけで待つ: 墨の絵を描き終えるまで、墨の絵と署名を表示する。
- 門をくぐる: 色を差す。
- 庭: イントロを終えた状態。

ハイコントラストのときは、舞台を全て消すため、イントロを表示しない。  
画面の挙動は [top-garden](../../../screens/site/top-garden.md) にある。

### 池の鯉と水と砂の反応

庭を彩る装飾として、池の鯉と、池と砂を押したときの反応を置く。  
見えなくても失う情報はない。  
画面の挙動は [top-garden](../../../screens/site/top-garden.md) にある。

- 押しても反応しない文章のまとまりは、属性 `data-garden-margin` で示す。
- 鯉と砂のコードは別ファイルに分け、イントロを表示しないときは、庭を表示した後に読み込む。
  イントロを表示するときは、最後まで見たときもスキップしたときも、イントロを終えた後に読み込む。
  組み立てを途中で止めた場合は読み込まない。
- 鯉と砂のファイルを読み込めないときは、コンソールに警告だけを出す。

### 庭を出さないときの背景

`ink-gate` の `ink-background.logic.ts` は、イントロの墨の絵の SVG から、色を持たない背景の SVG を生成する。  
表示するページでは、`shared/ink-background/` の表示コンポーネントが、この SVG を CSS の mask として画面全体に敷く。  
ハイコントラストで背景を表示しないのは、背景の絵が装飾であるため。  
シリーズのページと 404 のページに背景を表示しないのは、ヘッダーから移動する先のページではないため。  
画面の挙動は [top-garden](../../../screens/site/top-garden.md)、[article-list](../../../screens/articles/article-list.md)、[series-detail](../../../screens/articles/series-detail.md)、[not-found](../../../screens/site/not-found.md) にある。  
ADR: [ink-background-as-css-mask](../../../../apps/web/adr/ink-background-as-css-mask.md)

### 表示の設定の面

設定の面には React を配らない。  
`Switch` と `IconButton` を静的な HTML に描き、`SiteSettingsPopover.astro` の小さな script で動かす。  
面は HTML の `popover` にする。  
Esc と面の外のクリックで閉じ、Esc で閉じたら歯車にフォーカスを戻す。  
設定のキーと値は [サイト（apps/web）の Design Doc の「表示の設定」](../../../../apps/web/DesignDoc.md#表示の設定) にある。  
画面の挙動は [site-settings-dialog](../../../screens/site/site-settings-dialog.md) にある。

- この script はトップに配るが、「動きのために配る JavaScript は 0 バイト」の対象にしない。
  動きを付けるためではなく、動きを止める設定を切り替えるための script であるため。
- 表示の設定の面を開閉するときの帯と歯車の形の扱いは [top-garden](../../../screens/site/top-garden.md) にある。
- 歯車の固定の配置は `garden-scene` の `GardenStage.module.css` に、ガラスの面の指定は `pages/index.astro` と `pages/index.module.css` にある。
- 面はフッターの外に置く。
- 庭を表示しているトップかは、`html` の class `stage-on` で受け渡す。面は、この class があるときだけ、共通のメニュー用のガラスの面にする。
- 面を歯車の上に置くのは、歯車が画面の下端の近くにあるため。
- 季節と時間帯の選択ボタンは、`band` のボタングループで描く。
  - packages/ui の ADR: [radius-shadow-and-stitch](../../../../packages/ui/adr/radius-shadow-and-stitch.md)
- 庭を表示しているトップで季節か時間帯を選んだときにページを読み込み直すのは、場面が組み立てるときに季節と時間帯を決めるため。
- `localStorage` を読めない端末で季節と時間帯を選べないのは、庭を表示しているトップで選ぶと読み込み直し、読み込み直したページでは `auto` に戻るため。
- 「イントロをもう一度見る」ボタンの URL の引数には `intro` を使う。
- 「イントロをもう一度見る」ボタンをアニメーションか庭の表示がオフの間に無効にするのは、イントロが庭を表示していてアニメーションがオンのときだけ再生できるため。

## Constraints

画面の挙動は [top-garden](../../../screens/site/top-garden.md)、[site-settings-dialog](../../../screens/site/site-settings-dialog.md)、[site-layout](../../../screens/site/site-layout.md) にある。

- 5 つの兄弟機能は互いを import しない。`fvsa-rule.mjs` の検査が止める。
- `garden-stage` の `stage.adapter.ts` の関数は文字列にして `head` に埋め込むため、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを表示するときだけ読み込む。SVG と場面のバンドルの gzip のサイズには上限を置く。
  - ADR: [ink-gate-svg-on-first-visit](../../../../apps/web/adr/ink-gate-svg-on-first-visit.md)
- `localStorage` を読めないか書けない端末では、最初の訪問かを判定できないため、最初の訪問として扱わない。
- 場面の組み立ては、実時間で 8ms ごとにメインスレッドを空けながら進める。
  6 秒の時点で組み立ての途中なら判定せず、100ms ごとに確認して、組み立てが終わってから判定する。
  組み立てが終わるのを待つ時間に上限を置かない。
  - 組み立ての段の数は決まっていて、例外が起きたとき、WebGL のコンテキストが失われたとき、庭の表示をオフにしたときは、待たずに通常のページに戻る。
    上限を置くと、遅い端末で組み立てが進んでいても庭が表示されなくなる。
- 庭を表示していないトップで庭の表示をオンにしたときにページを読み込み直すのは、庭を表示するかを描く前の `head` のスクリプトが決めるため。
- 帯が出る前のサイトロゴは、`html` に `garden-ready` が付いた後に、次の CSS の値と変数で描画する。
  - 色とフォーカスの輪の色は `--scroll-text` に合わせる。
  - 文字の周囲は、`--scroll-margin-color` で 2px の `drop-shadow` を 4 枚重ねてぼかす。
  - フォーカスの枠は、ロゴの色の輪のすぐ外に `--scroll-margin-color` の線 2px を足した 2 色（`data-focus-ring="double"`）にする。
- `scroll-colors.adapter.ts` が、`--scroll-text` と同じ場所で `SCROLL_TEXT_COLORS[time].margin` を `--scroll-margin-color` に設定する。
- 庭を表示しているトップの作品の画像（明暗の組）が読む時間帯の値は、属性 `data-time` で受け渡す。
- 本文は、庭を表示するときも表示しないときも、同じ HTML を同じ順で読ませる。本文を別の要素へ移さず、立体の場面にも載せない。
- フォーカスした要素が、固定したヘッダーとボタンの帯に隠れないように、ページに `scroll-padding` を付ける。
  幅 48rem 未満では、帯が下端から覆う高さ `--garden-nav-cover`（70px と安全な領域）に 0.5rem を足した値を `scroll-padding-block-end` にする。
- ハイコントラスト（`forced-colors: active`）では、帯が出る前のサイトロゴは `filter: none` でぼかしを消し、外側の線（`box-shadow`）が出ない 1 重の輪とシステムの色（`LinkText`）にする。
- 場面の色の値は `garden-scene` の `ink/scene-colors.logic.ts` の 1 か所にだけ書く。
- E2E の `data-testid` と画面仕様書の画面 ID の `top-garden` は維持する。
- 鯉と砂のコードは `vite.worker.format: "es"` と動的 `import()` で初回の場面のバンドルから分け、庭を表示した後に読み込む。
  `check-garden-bundle.mjs` は、初回バンドルの gzip 上限（160,000 バイト）と遅延して読み込む鯉と砂のファイルの gzip 上限（20,000 バイト）を確認する。
  Astro 7.4.11 は worker の分割ファイルを配信の出力へ移さないため、`minify/lazy-chunks-plugin.adapter.ts` が配信の出力へ書き出す。
  Astro が移すようになったら、`minify/lazy-chunks-plugin.adapter.ts` を削除できる。
