---
type: feature-design
title: トップの水墨の門と立体の庭
description: トップの水墨の門と立体の庭の目的、範囲、3 つのディレクトリの構成と import の向き、head のスクリプトから場面のバンドルまでの流れ、表示の設定の面、コードに出ない制約
status: draft
governs:
  - apps/web/src/features/top-garden/
verified_commit: unverified
---

# トップの水墨の門と立体の庭

## Purpose

トップ（`/`）の最初の訪問で、署名と水墨の門を筆の順に描き、色を差して立体の庭に移し、カメラが門をくぐる。  
2 回目以降の訪問は、門の内側の庭をイントロなしで出す。  
どちらの訪問でも、プロフィールの 3 つのセクションを、庭の木の枝に掛けた和紙に置く。  
動きの規則の例外と、表示の設定のキーと値は [サイト（apps/web）の Design Doc](../../../DesignDoc.md#動きの規則の例外) にある。

- ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった立体の庭にプロフィールを置く](../../../adr/sumi-gate-and-garden.md)
- ADR: [トップの庭の絵を、訪問者の端末の日付と時刻で、季節と時間帯ごとに変える](../../../adr/garden-by-season-and-time.md)

## Scope

持つもの。

- 墨の絵と署名の SVG を作るコード
- トップの `head` で、季節、時間帯、庭とイントロを出すかを決めるスクリプト
- three で庭を描く場面のバンドル
- プロフィールの HTML と、トップの表示の設定の面と歯車のボタン（`SiteSettingsPopover.astro`、`SiteSettingsButton.tsx`）

持たないもの。

- 背景の薄墨の絵の表示。`apps/web/src/components/ink-background/` が持つ。生成のコードの `ink/ink-background.ts` はここに置く。
- 版画風の図柄と、それを描く `ArtBand`。[挿絵の Design Doc](../../../../../packages/ui/src/art/DesignDoc.md) が持つ。
- 紙と墨の色のトークン。[デザインシステム（packages/ui）の Design Doc](../../../../../packages/ui/DesignDoc.md) が持つ。
- プロフィールの値。`apps/web/src/data/profile.ts` が持つ。

## Structure and Flow

コードは、動く場所と制約の違う 3 つのディレクトリに分ける。  
墨の絵と場面の両方が読む配置、乱数、イントロの時刻は、このディレクトリの直下に置く。  
次の図は、3 つのディレクトリが動く場所と、その間とほかのディレクトリへの import の向きと、場面がプロフィールを和紙に置く操作を示す。

```mermaid
flowchart TD
    subgraph build ["ビルドのとき（Node）。墨の絵と署名のファイルだけはブラウザ"]
        ink["ink/<br/>墨の絵と署名の SVG を作るコード、墨の絵と署名のファイル"]
    end
    subgraph head ["トップの head（ブラウザ）"]
        stage["stage/<br/>季節、時間帯、庭とイントロを出すか"]
    end
    subgraph bundle ["場面のバンドル（ブラウザ）"]
        scene["scene/<br/>three の庭、和紙の文、庭の中のボタン"]
    end
    shared["layout / rng / intro-timing"]
    settings["components/site-settings"]
    sign["components/sign"]
    profile["Profile.astro"]
    ink --> shared
    ink --> sign
    scene --> shared
    stage -->|"墨の絵のファイルの URL"| ink
    stage -->|"場面のバンドルの URL"| scene
    scene -. "型だけ" .-> stage
    stage --> settings
    scene --> settings
    scene -->|"和紙の位置に置く"| profile
```

### head のスクリプト

全てのページの `head` が表示の設定を `html` の属性に書いた後に、トップの `head` のスクリプトが季節と時間帯を属性に、庭とイントロを出すかを class に書く。  
庭を出すときだけ場面のバンドルを読み込み、イントロを出すときだけ墨の絵と署名のファイルを並べて読み込む。  
バンドルの読み込みに失敗したときと、6 秒たっても場面が準備できないときは、このスクリプトが `stage-on` と `intro` を外し、ふつうのページに戻す。

### 場面のバンドル

場面のバンドルは庭を組み立て、最初の訪問ではイントロの段を進め、描き始めた後の状態を `html` の class に書く。  
WebGL を使えない端末、描く途中の例外、WebGL のコンテキストの喪失では、場面のバンドルが `stage-on` と `intro` を外す。  
墨の絵と署名のファイルが届かないときは、head のスクリプトが class `ink-failed` を書き、場面のバンドルが庭を止めてふつうのページに戻す。  
イントロの各段の時刻は、`intro-timing.ts` と、`ink/InkGate.astro` と `scene/GardenStage.astro` の `<style>` にある。  
庭の中のボタンの並びは `scene/GardenStage.astro` にある。

### 庭を出さないときの背景

`ink/ink-background.ts` は、イントロの墨の絵の SVG から、色を持たない背景の SVG を作る。  
庭を出さないときのトップと、記事の一覧とプレイグラウンドの一覧は、`components/ink-background/` の表示のコンポーネントで、この SVG を CSS の mask として画面全体に敷く。  
ハイコントラスト（`forced-colors: active`）では、背景を出さない。  
背景の絵は装飾であるためである。  
シリーズのページと 404 のページには出さない。  
ヘッダーから移る先のページではないためである。  
ADR: [庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く](../../../adr/ink-background-as-css-mask.md)

### 表示の設定の面

設定の面は、React を配らずに、`Switch` と `IconButton` を静的な HTML に描き、`SiteSettingsPopover.astro` の小さな script で動かす。  
面は HTML の `popover` にし、Esc と面の外のクリックで閉じ、閉じたら歯車にフォーカスを戻す。  
設定のキーと値は [サイト（apps/web）の Design Doc の「表示の設定」](../../../DesignDoc.md#表示の設定) にある。

- この script はトップに配るが、「動きのために配る JavaScript は 0 バイト」の対象にしない。
  動きを付けるためでなく、動きを止める設定を切り替えるための script だからである。
- 歯車は、トップの最後のフッターの右端に置く。
  フッターは、ヘッダーと同じ太さの罫で本文と区切る。
  庭を出している間は、フッターを隠し、歯車だけを画面の右下に出す。
  置き場は `scene/GardenStage.astro` にある。
- 面はフッターの外に置く。
  トップの庭がフッターに掛ける霞の色を、面に引き継がないためである。
- 面を開いている間は、トップの庭の矢印キーでの移動を受けない。
- 面は、開くときに歯車の上に、右端を歯車にそろえて置く。
  歯車は画面の下端の近くにあるためである。
- 面には、季節と時間帯のそれぞれに、自動を含む 5 つのボタンを 1 つの帯（`role="group"` のボタンのグループ）に並べ、押したボタンを `aria-pressed` で示す。
  - 帯は、`band` のボタングループで描き、5 つのボタンを同じ幅で 1 行に並べる（[packages/ui の radius-shadow-and-stitch](../../../../../packages/ui/adr/radius-shadow-and-stitch.md)）。
- 庭を出しているトップで季節か時間帯を選ぶと、ページを読み込み直す。
  場面は、組み立てるときに季節と時間帯を決めるためである。
  - 今の値と同じボタンを押したときは、読み込み直さない。
  - `localStorage` を読めない端末では、季節と時間帯を選べない。
    庭を出しているトップで選ぶと読み込み直し、読み込み直したページでは `auto` に戻るためである。
- 面には、トップのイントロをもう一度見るボタンも置く。
  押すと、URL に引数 `intro` を付けてトップを開く。
  - アニメーションか庭の表示がオフの間は、ボタンを無効にする。
    イントロは、庭を出していて、アニメーションがオンのときだけ流せるためである。

## Constraints

- ディレクトリの間の import は、`scene/` から `stage/` への型と、`stage/` から `ink/` と `scene/` へのファイルの URL（`?worker&url`）だけを許す。`ink/` は `stage/` と `scene/` を import せず、`scene/` は `ink/` を import しない。`oxlint.config.ts` の `no-restricted-imports` が止める。
  - `import { type X }` の形は Oxlint が通すので、`import type` で書く。
  - `../stage/../scene` のように途中で戻るパスと、直下のファイルを通った間接の import は、lint が止めないので、レビューで見る。
- `stage/` の関数は文字列にして `head` に埋め込むので、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを出すときだけ読み込む。SVG と場面のバンドルの gzip のサイズには上限を置く。
  - ADR: [墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む](../../../adr/ink-gate-svg-on-first-visit.md)
- `localStorage` を読めないか書けない端末では、最初の訪問かを判定できないので、イントロを出さずに庭だけを出す。
- 場面の組み立ては同期の処理でメインスレッドを占め、その間はタイマーが動かない。6 秒の判定は、組み立てを終えてから行う。
- 庭を出すかは描く前の `head` のスクリプトが決めるので、庭を出していないトップで庭の表示をオンにしたときは、ページを読み込み直す。
- 場面の色の値は `scene/scene-colors.ts` の 1 か所にだけ書く。

## Open Questions

なし
