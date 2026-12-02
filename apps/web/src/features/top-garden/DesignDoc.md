---
type: feature-design
title: トップの水墨の門と立体の庭
description: トップの水墨の門と立体の庭の目的、範囲、3 つのディレクトリの構成と import の向き、head のスクリプトから場面のバンドルまでの流れ、コードに出ない制約
status: draft
governs:
  - apps/web/src/features/top-garden/
verified_commit: unverified
---

# トップの水墨の門と立体の庭

## Purpose

トップ（`/`）の最初の訪問で、署名と水墨の門を筆の順に描き、色を差して立体の庭に移し、カメラが門をくぐる。
2 回目以降の訪問は、門の内側の庭をイントロなしで出し、プロフィールの 3 つのセクションを庭の木の枝に掛けた和紙に置く。
サイトの全体像と、動きの規則の例外は [全体の Design Doc の「動き」](../../../../../docs/design/DesignDoc.md#動き) にある。

- ADR-0026: [トップの最初の訪問で水墨の門を描き、門をくぐった立体の庭にプロフィールを置く](../../../../../docs/adr/0026-sumi-gate-and-garden-on-top.md)
- ADR-0027: [トップの庭の絵を、訪問者の端末の日付と時刻で、季節と時間帯ごとに変える](../../../../../docs/adr/0027-garden-by-season-and-time.md)

## Scope

持つもの。

- 墨の絵と署名の SVG を作るコード
- トップの `head` で、季節、時間帯、庭とイントロを出すかを決めるスクリプト
- three で庭を描く場面のバンドル
- プロフィールの HTML と、トップの表示の設定の面と歯車のボタン

持たないもの。

- 背景の薄墨の絵の表示。`apps/web/src/components/ink-background/` が持つ。生成のコードの `ink/ink-background.ts` はここに置く。
- 版画風の挿絵の版の仕様。[挿絵の Design Doc](../../../../../packages/ui/src/art/DesignDoc.md) が持つ。
- 紙と墨の色のトークン。[デザインシステム（packages/ui）の Design Doc](../../../../../packages/ui/DesignDoc.md) が持つ。
- プロフィールの値。`apps/web/src/data/profile.ts` が持つ。

## Structure and Flow

コードは、動く場所と制約の違う 3 つのディレクトリに分ける。
墨の絵と場面の両方が読む配置、乱数、イントロの時刻は、このディレクトリの直下に置く。

```mermaid
flowchart TD
    subgraph build ["ビルドのとき（Node）"]
        ink["ink/<br/>墨の絵と署名の SVG"]
    end
    subgraph head ["トップの head（ブラウザ）"]
        stage["stage/<br/>季節、時間帯、庭とイントロを出すか"]
    end
    subgraph bundle ["場面のバンドル（ブラウザ）"]
        scene["scene/<br/>three の庭、和紙の文、庭の中のボタン"]
    end
    shared["layout / rng / intro-timing"]
    settings["components/site-settings"]
    profile["Profile.astro"]
    ink --> shared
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

### 場面のバンドル

場面のバンドルは庭を組み立て、最初の訪問ではイントロの段を進め、描き始めた後の状態を `html` の class に書く。
読み込みの失敗、WebGL を使えない端末、描く途中の例外、6 秒たっても場面が準備できないときは、庭を外してふつうのページに戻す。

### 庭を出さないときの背景

`ink/ink-background.ts` は、イントロの墨の絵の SVG から、色を持たない背景の SVG を作る。
庭を出さないときのトップと、記事の一覧とプレイグラウンドの一覧は、`components/ink-background/` の表示のコンポーネントで、この SVG を CSS の mask として画面全体に敷く。
コミットした SVG と生成の出力が同じであることを、ユニットテストが確認する。
ADR-0082: [トップと記事とプレイグラウンドの一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く](../../../../../docs/adr/0082-ink-background-as-css-mask.md)

## Constraints

- ディレクトリの間の import は 5 つの向きだけを許し、`oxlint.config.ts` の `no-restricted-imports` が止める。`ink/` と `scene/` は互いを import せず、`scene/` から `stage/` へは型だけ、`stage/` から `ink/` と `scene/` へはファイルの URL（`?worker&url`）だけにする。
- `stage/` の関数は文字列にして `head` に埋め込むので、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを出すときだけ読み込む。サイズの上限は、ユニットテストが確認する。
  - ADR-0080: [墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む](../../../../../docs/adr/0080-ink-gate-svg-loaded-on-first-visit.md)
- `localStorage` を読めない端末では、最初の訪問かを判定できないので、イントロを出さずに庭だけを出す。
- 場面の組み立ては同期の処理でメインスレッドを占め、その間はタイマーが動かない。6 秒の判定は、組み立てを終えてから行う。
- 庭を出すかは描く前の `head` のスクリプトが決めるので、庭を出していないトップで庭の表示をオンにしたときは、ページを読み込み直す。
- 場面の色の値は `scene/scene-colors.ts` の 1 か所にだけ書く。
- トップの Lighthouse の合否の測り方は、ADR にある。
  - ADR-0078: [トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する](../../../../../docs/adr/0078-top-lighthouse-gpu-and-throttling.md)

## Open Questions

### 未解決の論点

- トップの季節の差し色を、ほかのページにも表示するか: [PRD の Open Questions](../../../../../docs/PRD.md#open-questions)
