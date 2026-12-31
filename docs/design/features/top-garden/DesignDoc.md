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
最初の訪問では、イントロの段階を進める。  
WebGL を使えないとき、描く途中で例外が起きたとき、WebGL のコンテキストが失われたときは、場面のバンドルが `stage-on` と `intro` を外す。  
場面の準備の途中で庭の表示をオフにしたときと、組み立てが失敗したときも、場面のバンドルが通常のページに戻す。  
墨の絵と署名のファイルが届かないときは、head のスクリプトが class `ink-failed` を書き、場面のバンドルが庭を止めて通常のページに戻す。  
通常のページに戻すときは、読んでいた文が画面に残るように、スクロールの位置を合わせる。  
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
  - 進み具合が 1.35 を超えて池に近づく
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

- 鯉と砂: 池に 6 匹の鯉を泳がせる。
  - 池を押すと波紋が出て、鯉が押した場所へ集まる。
  - 砂を押すと輪の模様が付き、約 11 秒で消える。
  - 押して届く範囲はカメラから 22m までの池と砂。
  - 鯉が現れる前の場所でも、見えている池は押せて波紋が出る。
  - 反応する池か砂の上にマウスを載せると、カーソルが `pointer` になる。
- 押せる範囲と反応しない条件: 文章のまとまり（`data-garden-margin` の付いた要素）の外側の余白から見えている池と砂は押せる。
  まとまりの中は文字の無い所も反応しない。
  - リンク、ボタン、`<summary>`、入力の要素の上では反応しない。
  - popover の上と、popover が開いている間は反応しない。
    popover が開いているときに押し始めた操作は、面の外を押して閉じる操作を含めて反応しない。
  - 始点が反応しない要素の中の操作は反応しない。
  - 押し始めから、マウスは 3px、指とペンは 10px を超えて動いた操作は反応しない。
  - `pointerdown` の無い `click` は反応しない。
  - 文章のまとまり（`data-garden-margin`）の中、移動の帯、ヘッダー、フッターでは反応しない。
  - イントロの間、場所の移動の間、アニメーションがオフの間は反応しない。
- 共通の制約:
  - 装飾として扱い、キーボードのフォーカス対象にせず、読み上げない。
    見えなくても失う情報はない。
  - アニメーションがオフのときは、鯉は止まり、押しても反応しない。
    アニメーションを途中でオフにすると、鯉と波紋と砂の輪はその場で止まる。
  - スクロールの操作と競合させない。
  - 鯉と砂のコードは別ファイルに分け、再訪は庭を表示した後に読み込む。
    初回の訪問は、最後まで見たときもスキップしたときも、イントロを終えた後に読み込む。
    組み立てを途中で止めた場合は読み込まない。
  - 鯉と砂のファイルを読み込めないときは、庭の表示を続け、コンソールに警告だけを出す。

### 庭を出さないときの背景

`ink-gate` の `ink-background.logic.ts` は、イントロの墨の絵の SVG から、色を持たない背景の SVG を生成する。  
庭を表示しないときのトップと記事一覧は、`shared/ink-background/` の表示コンポーネントで、この SVG を CSS の mask として画面全体に敷く。  
ハイコントラスト（`forced-colors: active`）では、背景を表示しない。  
背景の絵は装飾であるため。  
シリーズのページと 404 のページには表示しない。  
ヘッダーから移動する先のページではないため。  
ADR: [ink-background-as-css-mask](../../../../apps/web/adr/ink-background-as-css-mask.md)

### 表示の設定の面

設定の面には React を配らない。  
`Switch` と `IconButton` を静的な HTML に描き、`SiteSettingsPopover.astro` の小さな script で動かす。  
面は HTML の `popover` にする。  
Esc と面の外のクリックで閉じ、閉じたら歯車にフォーカスを戻す。  
設定のキーと値は [サイト（apps/web）の Design Doc の「表示の設定」](../../../../apps/web/DesignDoc.md#表示の設定) にある。

- この script はトップに配るが、「動きのために配る JavaScript は 0 バイト」の対象にしない。
  動きを付けるためではなく、動きを止める設定を切り替えるための script であるため。
- 歯車は、トップの最後のフッターの右端に置く。
  フッターは、2px の墨の罫で本文と区切る。
  庭を表示している間は、フッターの罫と背景を隠し、歯車だけを画面の右下に固定してカプセル形のガラスの面にする。
  幅 48rem 未満では、帯の右に 0.5rem 空けた位置（右端と下端から 0.75rem、下端は安全な領域を足す）に 3.625rem（58px）の円で置き、歯車の絵は 24px 四方のままとする。
  帯がアイコンだけの形に縮むと 48px の円になる。
  表示の設定の面を開閉するときの帯と歯車の形の扱いは [本文のスクロールと庭のカメラ](#本文のスクロールと庭のカメラ) にある。
  固定の配置は `garden-scene` の `GardenStage.module.css` に、ガラスの面の指定は `pages/index.astro` と `pages/index.module.css` にある。
- 庭を表示している間は、場所を移動するボタンの帯に、記事の画面と共通のカプセル形のガラスの面を使い、帯を左へ寄せて右に歯車の場所を空ける。
  幅 48rem 以上では、現在の場所のボタンを薄い緑の背景（`primary-surface`）と太字で示す。
  幅 48rem 未満では高さ 3.625rem（58px）とし、左右に 0.75rem、下端に 0.75rem と安全な領域を空ける。
  全項目の文字の太さを `--app-text-label-weight`（700）でそろえ、現在の項目を `--app-color-primary` の文字と `--app-color-primary-surface` の薄い背景で示す。
  押している間は背景の色を付け、現在の項目は暗くし、強制カラーでは 2px の `Highlight` の枠を付ける。
  幅 320px の画面でも帯と歯車を重ねず、帯のボタンと歯車をどちらも 44px 四方以上で押せるようにする。
- キーボードのフォーカスは、ヘッダー、本文、場所を移動するボタンの帯、歯車の順に進める。
- 面は画面の下の帯より手前に表示し、帯に隠さない。
- 面はフッターの外に置く。
  庭を表示しているトップ（`html.stage-on`）でだけ、共通のメニュー用のガラスの面にする。
  庭を表示していないトップでは、不透明の面にする。
- 面は、開くときに歯車の上に、右端を歯車にそろえて置く。
  歯車は画面の下端の近くにあるため。
- 面には、季節と時間帯のそれぞれに、自動を含む 5 つのボタンを 1 つの帯（`role="group"` のボタンのグループ）に並べ、押したボタンを `aria-pressed` で示す。
  - 帯は `band` のボタングループで描き、5 つのボタンを同じ幅で 1 行に並べる（[packages/ui の radius-shadow-and-stitch](../../../../packages/ui/adr/radius-shadow-and-stitch.md)）。
- 庭を表示しているトップで季節か時間帯を選ぶと、ページを読み込み直す。
  場面は組み立てるときに季節と時間帯を決めるため。
  - 現在の値と同じボタンを押したときは、読み込み直さない。
  - `localStorage` を読めない端末では、季節と時間帯を選べない。
    庭を表示しているトップで選ぶと読み込み直し、読み込み直したページでは `auto` に戻るため。
- 面には、トップのイントロをもう一度見るボタンも置く。
  押すと、URL に引数 `intro` を付けてトップを開く。
  - アニメーションか庭の表示がオフの間は、ボタンを無効にする。
    イントロは、庭を表示していて、アニメーションがオンのときだけ再生できるため。

## Constraints

- 5 つの兄弟機能は互いを import しない。`fvsa-rule.mjs` の検査が止める。
- `garden-stage` の `stage.adapter.ts` の関数は文字列にして `head` に埋め込むため、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを表示するときだけ読み込む。SVG と場面のバンドルの gzip のサイズには上限を置く。
  - ADR: [ink-gate-svg-on-first-visit](../../../../apps/web/adr/ink-gate-svg-on-first-visit.md)
- `localStorage` を読めないか書けない端末では、最初の訪問かを判定できないため、イントロを表示せずに庭だけを表示する。
- 場面の組み立ては、実時間で 8ms ごとにメインスレッドを空けながら進める。
  6 秒の時点で組み立ての途中なら判定せず、100ms ごとに確認して、組み立てが終わってから判定する。
  組み立てが終わるのを待つ時間に上限を置かない。
  - 組み立ての段の数は決まっていて、例外が起きたとき、WebGL のコンテキストが失われたとき、庭の表示をオフにしたときは、待たずに通常のページに戻る。
    上限を置くと、遅い端末で組み立てが進んでいても庭が表示されなくなる。
  - 最初の訪問では、組み立てが終わるまで本文は透明のままで、「スキップ」ボタンも表示しない。
- 庭を表示するかは描く前の `head` のスクリプトが決めるため、庭を表示していないトップで庭の表示をオンにしたときは、ページを読み込み直す。
- 庭と文字の色は時間帯だけで決め、ライトとダークのテーマでは変えない。
  - 庭を表示しているトップの作品の画像（明暗の組）は、`data-time` が `night` のとき暗い側、それ以外は明るい側にする。
    ハイコントラスト（`forced-colors: active`）で庭を表示しないときは、サイトのテーマで選ぶ。
- 庭を表示しているトップでも、ヘッダーは 40px を超えてスクロールしたときに透過ガラスの帯を表示し、下スクロールでは隠さない。
  帯が出る前は、押せるようになった明るさの切り替えボタンの後ろにカプセル形のガラスの面を敷く。
  - 帯が出る前のサイトロゴは、面を敷かずに庭の上に直接置き、庭を描いた後に色とフォーカスの輪の色を庭の本文の文字の色（`--scroll-text`）に合わせる。庭を描くまで（`html` に `garden-ready` が付くまで）はテーマの色にする。
  - 帯が出る前のサイトロゴの文字の周囲は、庭を描いた後に `--scroll-margin-color` で 2px の `drop-shadow` を 4 枚重ねてぼかす。
  - 帯が出る前のサイトロゴのフォーカスの枠は、庭を描いた後にロゴの色の輪のすぐ外に `--scroll-margin-color` の線 2px を足した 2 色（`data-focus-ring="double"`）にする。
  - `scroll-colors.adapter.ts` が、`--scroll-text` と同じ場所で `SCROLL_TEXT_COLORS[time].margin` を `--scroll-margin-color` に設定する。庭を描くまではテーマの色の輪 1 本で、ぼかしが無い。
  - 帯が出た後のサイトロゴは、サイトのテーマの色にする。
- 本文は、庭を表示するときも表示しないときも、同じ HTML を同じ順で読ませる。本文を別の要素へ移さず、立体の場面にも載せない。
- フォーカスした要素が、固定したヘッダーとボタンの帯に隠れないように、ページに `scroll-padding` を付ける。
  幅 48rem 未満では、帯が下端から覆う高さ `--garden-nav-cover`（70px と安全な領域）に 0.5rem を足した値を `scroll-padding-block-end` にする。
- イントロの間は、本文が出るまで、本文のリンク、ボタン、開閉の見出し（経歴と、執筆の「ほかの N 件」）にフォーカスを移さない。
- ハイコントラスト（`forced-colors: active`）では、庭の canvas を表示せず、文の後ろをシステムの色にする。
  帯が出る前のサイトロゴも `filter: none` でぼかしを消し、外側の線（`box-shadow`）が出ない 1 重の輪とシステムの色（`LinkText`）にする。
- 場面の色の値は `garden-scene` の `ink/scene-colors.logic.ts` の 1 か所にだけ書く。
- E2E の `data-testid` と画面仕様書の画面 ID の `top-garden` は維持する。
- 鯉と砂のコードは `vite.worker.format: "es"` と動的 `import()` で初回の場面のバンドルから分け、庭を表示した後に読み込む。
  `check-garden-bundle.mjs` は、初回バンドルの gzip 上限（160,000 バイト）と遅延して読み込む鯉と砂のファイルの gzip 上限（20,000 バイト）を確認する。
  Astro 7.4.11 は worker の分割ファイルを配信の出力へ移さないため、`minify/lazy-chunks-plugin.adapter.ts` が配信の出力へ書き出す。
  Astro が移すようになったら、`minify/lazy-chunks-plugin.adapter.ts` を削除できる。

## Open Questions

なし
