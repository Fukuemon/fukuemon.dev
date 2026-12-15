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

コードは、動く場所と制約の違う 3 つの子のディレクトリ（`ink/`、`scene/`、`stage/`）に分け、`fvsa` の機能の規則（[層と置き場](../../../../../context/codebase/fvsa.md#layers)）に従わせる。  
この構成への組み直しは未実装で、今のコードには、子から親の直下と兄弟の子への import が残っている。

- 子は、親の直下のファイルと兄弟の子を import しない。兄弟の子のファイルの URL（`?worker&url`）と、子が使う値は、親の直下のファイルが import して渡す。
- 墨の絵と場面の両方が使う、業務の知識を持つ配置、季節、時刻の判定は `apps/web/src/domain/` に、業務の知識を持たない乱数は `apps/web/src/shared/lib/` に置く。
  - トップの庭だけが使うが、子から親の直下を参照できないため、この 2 つの層に置き、降格の候補に出ても機能へ戻さない（[層と置き場の Promotion](../../../../../context/codebase/fvsa.md#promotion)）。
- `scene/` が `stage/` から読む季節と時間帯の型は、`apps/web/src/domain/` の型の定義へ移し、`scene/` と `stage/` の両方が `domain/` から読む。
- 署名と表示の設定の値の読み書きは、`apps/web/src/shared/` から import する。

次の図は、子が動く場所と、許す import の向きと、場面がプロフィールを和紙に置く操作を示す。

```mermaid
flowchart TD
    parent["features/top-garden の直下<br/>子を組み合わせ、子のファイルの URL と値を渡す"]
    subgraph build ["ビルドのとき（Node）。墨の絵と署名のファイルだけはブラウザ"]
        ink["ink/<br/>墨の絵と署名の SVG を作るコード、墨の絵と署名のファイル"]
    end
    subgraph head ["トップの head（ブラウザ）"]
        stage["stage/<br/>季節、時間帯、庭とイントロを出すか"]
    end
    subgraph bundle ["場面のバンドル（ブラウザ）"]
        scene["scene/<br/>three の庭、和紙の文、庭の中のボタン"]
    end
    domain["domain/<br/>配置、季節、時刻の判定"]
    sharedlib["shared/lib/<br/>乱数"]
    shared["shared/<br/>署名、表示の設定の値の読み書き"]
    profile["Profile.astro"]
    parent -->|"墨の絵のファイルの URL"| ink
    parent --> stage
    parent -->|"場面のバンドルの URL"| scene
    ink --> domain
    ink --> sharedlib
    ink --> shared
    scene --> domain
    scene --> sharedlib
    scene --> shared
    stage --> domain
    stage --> shared
    domain --> sharedlib
    scene -. "和紙の位置に置く（DOM）" .-> profile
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
  - 組み直した後は、`fvsa-rule.mjs` が子の間と子から親の直下への import を止め、この 3 つの例外は無くなる（[Structure and Flow](#structure-and-flow)）。
- `stage/` の関数は文字列にして `head` に埋め込むので、関数の外の名前を参照できない。
- 同じシードから同じ線と同じ SVG ができる。乱数を使う順は筆の呼び出しの順で決まり、線を足すか消すか並べ替えると、それより後の線が全て変わる。木の線は墨の絵の線より後に乱数を使い、墨の絵の線を変えない。
- 墨の絵と署名の SVG はトップの HTML に入れず、イントロを出すときだけ読み込む。SVG と場面のバンドルの gzip のサイズには上限を置く。
  - ADR: [墨の絵と署名の SVG を、トップの HTML に入れず、最初の訪問のときだけ読み込む](../../../adr/ink-gate-svg-on-first-visit.md)
- `localStorage` を読めないか書けない端末では、最初の訪問かを判定できないので、イントロを出さずに庭だけを出す。
- 場面の組み立ては同期の処理でメインスレッドを占め、その間はタイマーが動かない。6 秒の判定は、組み立てを終えてから行う。
- 庭を出すかは描く前の `head` のスクリプトが決めるので、庭を出していないトップで庭の表示をオンにしたときは、ページを読み込み直す。
- 場面の色の値は `scene/scene-colors.ts` の 1 か所にだけ書く。

## Open Questions

- 未実装: [Structure and Flow](#structure-and-flow) の子と層への組み直し（[#460](https://github.com/Fukuemon/fukuemon.dev/issues/460)）

組み直すタスクで、次の 9 件のファイルを次の単位に分ける。  
行数は今のファイルのものである。

| ファイル                    | 行数 | タスク                                                      | 分ける単位                                                                                                                    |
| --------------------------- | ---- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `scene/garden.ts`           | 410  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | WebGL2 と CSS3DRenderer の初期化、カメラの補間、フレームのループ、破棄                                                        |
| `scene/scene.ts`            | 356  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | 空と太陽と月、山並み、砂紋と苔、門と塀、石と池の組み立てを、地形、構造物、自然物に分ける                                      |
| `ink/ink-art.ts`            | 292  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | 水墨の絵の座標のデータと、描く手順                                                                                            |
| `ink/brush.ts`              | 287  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | 曲線の補間と筆圧のサンプリングの計算と、墨の筆の描画                                                                          |
| `scene/GardenStage.astro`   | 261  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | `<style>` を、舞台の配置と各場面の見た目の単位に分ける                                                                        |
| `scene/garden-entry.ts`     | 254  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | イントロの遷移の制御と、追従するナビゲーションの配線                                                                          |
| `Profile.astro`             | 182  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | プロフィール、経歴、ポートフォリオの和紙のセクションごとの部品                                                                |
| `SiteSettingsPopover.astro` | 165  | [#483](https://github.com/Fukuemon/fukuemon.dev/issues/483) | `<script>` の設定の値の同期、ポップオーバーの位置の計算、スイッチと選択のイベントの配線。トップだけが使うので、この機能に残す |
| `ink/InkGate.astro`         | 135  | [#510](https://github.com/Fukuemon/fukuemon.dev/issues/510) | `<style>` の整理と、イントロの時刻を親から受け取る形                                                                          |
