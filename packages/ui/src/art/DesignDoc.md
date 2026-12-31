---
type: feature-design
title: 挿絵
description: 挿絵を置く場所、版画風の図柄の生成器から ArtBand までの構成、色と動きと読み上げの制約
status: stable
governs:
  - packages/ui/src/art/
  - packages/ui/src/base/ArtBand/
  - scripts/build-art.mjs
verified_commit: unverified
---

# 挿絵

## Purpose

挿絵は版面に加える和の感じの絵で、情報を伝えない。  
トップには、水墨の門の絵と立体の庭を置く。

- apps/web の ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった後は、縦のスクロールで進む立体の庭の前にプロフィールを出す](../../../../apps/web/adr/sumi-gate-and-garden.md)

庭を表示しないときのトップと記事一覧には、画面全体に薄墨の絵を敷く。  
トークンの色で描く版画風の図柄はカタログだけに置き、サイトのページには置かない。

- apps/web の ADR: [庭を出さないトップと一覧の画面全体に、霞が流れる薄墨の絵を CSS の mask で敷く](../../../../apps/web/adr/ink-background-as-css-mask.md)

サイトの全体像は [全体の Design Doc](../../../../docs/design/DesignDoc.md) に、画面のトークンとコンポーネントの全体は [デザインシステム（packages/ui）の Design Doc](../../DesignDoc.md) にある。

## Scope

持つもの。

- 挿絵を配置する場所と配置しない場所
- 版画風の図柄の SVG と、その生成器
- 版画風の図柄を帯として描画する `ArtBand`

持たないもの。

- 水墨の門の絵、立体の庭、薄墨の絵を生成するコード。[トップの水墨の門と立体の庭の Design Doc](../../../../docs/design/features/top-garden/DesignDoc.md) が持つ。
- 挿絵の濃さのトークン値。`packages/ui/src/tokens/app.tokens.json` と `app-dark.tokens.json` が持つ。
- 動きの規則は [全体の Design Doc の「動き」](../../../../docs/design/DesignDoc.md#動き) が、トップの庭と背景の霞の例外は [サイト（apps/web）の Design Doc の「動きの規則の例外」](../../../../apps/web/DesignDoc.md#動きの規則の例外) が持つ。

## Structure and Flow

生成器（`pnpm run build:art`）が版の仕様を共有するパラメータから SVG を生成し、`ArtBand` が SVG を文字列として読み込んで帯として描画する。  
次の図は、構成要素間の依存の向きを示す。  
矢印の起点が、矢印の終点を書き出すか、読み込むか、利用する。

```mermaid
flowchart LR
    gen["scripts/build-art.mjs<br/>版の仕様と図柄のパラメータ"]
    svg["packages/ui/src/art/<br/>図柄ごとの版の層と動きの層の SVG"]
    band["packages/ui/src/base/ArtBand/<br/>版の層と動きの層を重ねた帯"]
    catalog["カタログ"]
    gen -->|"書き出す（build:art）<br/>中身と比べる（check:art）"| svg
    band -->|"?raw で読む"| svg
    catalog -->|"図柄と置き方を渡す"| band
```

図柄は次の 3 つ。

- 青海波（`seigaiha`）: 版の層だけを持つ。
- 霞の山並み（`kasumi`）: 動きの層に霞の帯を持つ。
- 月と松（`moonPine`）: 動きの層に月を持つ。

図柄ごとの描き方と特徴は、`scripts/build-art.mjs` の各図柄の関数にある。

## Constraints

- 版画風の図柄は、文字の色（`--app-color-text`）と面の色（`--app-color-surface`）の 2 色だけで塗り、SVG に色の値を書かない。
  - テーマを切り替えると、色も一緒に切り替わる。
  - 霞の山並みと月と松の版の層の濃さは、層ごとの不透明度トークン（`--app-art-*`）で決め、テーマごとに切り替わる。
  - 青海波の濃さは、段ごとの不透明度を SVG に数値で書いており、テーマで替わらない。
- SVG を手動で修正せず、生成器を修正して書き出し、一緒にコミットする。
  - `pnpm run check` に含まれる `pnpm run check:art` が、生成器の出力と食い違う SVG を止める。
- SVG は帯の高さに関わらず下端を保つよう、下端に合わせて断ち落とす（`preserveAspectRatio="xMidYMax slice"`）。
- 動きの層は読み込んだ直後に 1 回だけ濃度を上げて表示し、5 秒を超えない。
  - 位置は動かさない。
  - 5 秒は WCAG 2.2.2 で停止手段を必要としない長さ。
- 挿絵は装飾のため、`ArtBand` は `aria-hidden="true"` を持ち、SVG に読み上げの名前を付けない。
- 挿絵は記事の本文、コードを動かす画面、フッターには置かない。
  - apps/web の ADR: [トップの最初の訪問で水墨の門を描き、門をくぐった後は、縦のスクロールで進む立体の庭の前にプロフィールを出す](../../../../apps/web/adr/sumi-gate-and-garden.md)
- `ArtBand` は子要素を受け取らないため、帯の中に文字を置けない。
  - 文字を重ねるときは、帯の外に霞と文字を重ねる。

## Open Questions

なし
