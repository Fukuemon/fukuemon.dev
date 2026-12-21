---
type: context
title: スタイリングの規約
description: apps/web と apps/playground のサイト共通 CSS、`:where()` と `data-*` の状態記述、44×44px の当たり判定、DESIGN.md と `check:raw-values` の除外理由
status: stable
governs:
  - apps/web/src/styles/site.css
  - apps/playground/src/playground.css
  - apps/web/src/features/articles/Prose.module.css
  - apps/web/src/features/garden-scene/garden-shared.css
  - apps/web/src/layouts/Page.module.css
  - apps/web/src/shared/band/band.module.css
  - packages/ui/DESIGN.md
  - packages/ui/src/base.css
  - packages/ui/src/tokens/focus.css
  - packages/ui/src/tokens/effects.css
  - packages/ui/src/tokens/theme.css
  - scripts/check-raw-values.mts
verified_commit: d82dce32
---

# スタイリングの規約

`packages/ui` のコンポーネントと、`packages/ui` で組む画面は [packages/ui/DESIGN.md](../../packages/ui/DESIGN.md) とそこから指す 3 文書に従う。  
この文書には `apps/web` と `apps/playground` のスタイリング規則と除外理由を置く。トークンの層は [デザインシステム（packages/ui）の Design Doc](../../packages/ui/DesignDoc.md#トークンの層) に、層の順と、CSS Modules への移行方針は [css-modules-and-stylelint](../../docs/adr/css-modules-and-stylelint.md) にある。
`apps/web` と `apps/playground` は CSS Modules で書く。Storybook は、移行が終わるまで Tailwind CSS v4 で書く。

## サイトの共通の CSS

- サイトの共通 CSS は `apps/web/src/styles/site.css` に置き、`layouts/SiteLayout.astro` が読み込む。
- `site.css` は `@fukuemon/ui` の `fonts.css`、`app.gen.css`、`app-dark.css`、`base.css`、`pele.css` を読む。Tailwind CSS は読まない。
  - ADR: [スタイルを CSS Modules で書き、design-system の stylelint と check-raw-values で原則を検査する](../../docs/adr/css-modules-and-stylelint.md)
- `.astro` のスタイルは、同じディレクトリの `*.module.css` に書く。`<style>` に書く例外は `InkBackground.astro`、`InkVeil.astro`、`InkGate.astro` の 3 つで、根拠は [packages/ui/DESIGN.md の「画面を作るときの原則」](../../packages/ui/DESIGN.md#画面を作るときの原則) にある。
  - 色と余白と文字は `var(--app-…)` で書く。ページの外枠など複数のページが使う規則は `layouts/Page.module.css` に置く。
  - 複数の部品が使うボタングループは `shared/band/band.module.css` に置く。
  - 庭の部品が共有する `@keyframes` と霞の色の組は、`features/garden-scene/garden-shared.css` に置く。
- 記事本文の要素スタイリングは `features/articles/Prose.module.css` の `.prose :where(...)` に書く。
  - Markdown から出る要素には class が付かないため要素セレクタで指定し、`:where()` で詳細度を 0 に抑える。rehype のプラグインと Expressive Code が書く class は `:global` で書く。
  - 外部のリンクの色だけは `site.css` に置く。`build-origins.ts` の `siteOriginCss` が `/styles/site.css` の `https://fukuemon.dev` をビルドの origin に置き換えるためである。本文は `data-prose` で受ける。
- 本文の表と図は `apps/web/src/shared/rehype/rehype-scroll-box.ts` が横スクロール可能なフォーカスできる枠で包む。縮めて本文幅に収めると表の列が潰れ、図の文字が 14px より小さくなるため。
  - Markdown の表には `caption` を書けないため、`packages/ui` の `Table` と異なり題を持たない。
  - 枠の右端は背景色で薄くする。
    `@keyframes` は `packages/ui/src/tokens/effects.css` に置き、`Prose.module.css` は `--app-motion-animation-name-scroll-fade-end` で参照する（`MOTION-TOKEN`）。
- コードブロックは Expressive Code が描く `pre` を横スクロールさせる。`.prose` の中の `pre` に、枠と同じ薄い色を付け、背景 `code-surface` の色にする。
  - Expressive Code のコピーのボタンとコードブロックの輪は、要素に `data-focus-ring` を付けられないので、`site.css` が共有の輪と同じ形で上書きする。
- Expressive Code の `styleOverrides` と Pele の図の色は、`var(--app-…)` で書く。Pele の図の色は `@fukuemon/ui/pele.css` が Pele の CSS 変数（`--pele-fg` など）にトークンを割り当てて決める。
  - apps/web の ADR: [mermaid の図を、ビルドでも島でも Pele で SVG にする](../../apps/web/adr/mermaid-with-pele.md)
- 記事に埋め込む実行環境の開くボタンは、Node で動く rehype（`rehype-playground.adapter.ts`）が素の `<button>` として書く。Node は `*.module.css` を読めないので、`buttonClassName` を import せず、`Prose.module.css` が `packages/ui` の `Button`（secondary、M）と同じ見た目を描く。
  - Astro のページが素の `<button>` に Button の見た目を付けるときは、`@fukuemon/ui/button-class-name` の `buttonClassName` を使う。
    要素には `data-focus-ring="outer"` を付ける。
- 本文は `SiteLayout.astro` の `<main>` に置く。スキップリンクは置かず `<main>` と `<h1>` で WCAG 2.4.1 を満たす。
- 検索エンジンに載せないページ（404 など）は `SiteLayout.astro` に `noindex` を渡し、canonical を出さず `<meta name="robots" content="noindex">` を出す。
- `scroll-padding-block-start` は画面上部に固定ヘッダを置くときにヘッダの高さに合わせて決める。

## CSS Modules の基盤

CSS Modules の基盤は、`apps/web` と `apps/playground` が使い、Tailwind CSS v4 で書く Storybook と同じツリーに併存する。

- トークンは `packages/ui/src/tokens/` の DTCG の JSON（`base.tokens.json`、`app.tokens.json`、`app-dark.tokens.json`）を置く。
  - `pnpm run build:tokens-css` が `app.gen.css` を作る。
  - 画面のコードはセマンティックトークンを `var(--app-…)` で書く。`--base-…` と `--app-dark-…` は `check:raw-values` の `BASE_PREFIXES` が止める。
  - ダークの切り替えは `app-dark.css` が `--app-…` に `--app-dark-…` を割り当てて行う。
- 輪の変種と選択色と動きの共有物は、`packages/ui/src/tokens/focus.css` と `effects.css` に置く。
  - 輪の変種は `data-focus-ring` の値（無し、`outer`、`inset`、`frame`、`peer`）で選ぶ。
  - ハイコントラストの選択色は `--app-forced-on` で、`@keyframes` と筆の線のマスクも `effects.css` にある。
  - 読み込み中の罫の動き（`--app-motion-animation-loading`）と、横に送る枠の右端の薄い色の `@keyframes` も `effects.css` に置く。
  - 薄い色の背景は `--app-scroll-fade-bg` で渡し、未設定なら `surface` になる。緩急は `--app-scroll-fade-ease` で、動きを減らす設定では `step-end` になる。
  - 画面に出さず読み上げにだけ渡す規則（`sr-only` 相当）は共有しない。
    使う `*.module.css` が持つ。
    持つ部品は、`LiveRegion`、`TextField`、`Link`、`LinkCard`、`ToolPane`、`ConsoleEntryList`、`HttpExchangeList`、`SeriesPager`、`TerminalKeyBar` である。
    `apps/playground` では、`titles`、`EditorPane`、`RowsTable`、`SqlRunRow`、`TableList` が持つ。
  - `*.module.css` の `:hover` で面や色を変える規則は、`@media (hover: hover)` で囲む。触る端末でタップした後に hover の面が残るのを防ぐためである。
    例外として、下線と筆の線を引く hover の装飾は囲まない。対象は `Link`、`Breadcrumb`、`SeriesPager`、`TableOfContents`、`LinkCard` の題の下線と、`apps/web` のヘッダーのナビの筆の線、記事本文と庭のプロフィールのリンクの罫である。タップした後に線が残っても、リンクの操作を妨げないためである。
  - `*.module.css` は輪を書かず、要素に `data-focus-ring` を付けて受ける。`@keyframes` の名前は CSS Modules が書き換えるので、`--app-motion-animation-…` の変数で参照する。
  - `theme.css` が `app.gen.css`、`app-dark.css`、`focus.css`、`effects.css` を読む。
  - そのため、移行したコンポーネントは Tailwind CSS で書く Storybook に埋め込んでも `--app-…` と輪を使える。
  - 移行済みの部品の中に Tailwind CSS で書く画面を置くときは、色の変数の優先順に注意する。Tailwind CSS のユーティリティは `--fd-color-…` を読み、`*.module.css` は `--app-color-…` を読むので、片方の接頭辞だけを上書きすると、もう片方の部品の色は変わらない。祖先で色を差し替えるときは、両方の接頭辞を同じ値にそろえる。
- 共有の `packages/ui/src/base.css` は初期化と、`focus.css` と `effects.css` の読み込みと、フォーカスの表示を `@layer base` に持つ。
  - Tailwind CSS で書く画面は読み込まない。`h1`〜`h6` に `font-family` を指定するため、Tailwind の見出しと混在するページでも読み込まない。読み込むのは `*.module.css` で書く画面のエントリー（`apps/web` の `site.css` と `apps/playground` の `playground.css`）だけである。
  - Tailwind CSS の preflight が担っていた初期化のうち、次の 7 つは、ここで受ける。
    - リンクの `text-decoration: inherit`
    - `img` と `video` の `height: auto`
    - `iframe` の `border: 0`
    - `[hidden]` の非表示
    - `input`、`select`、`textarea` の枠、余白、背景と、`option`、`fieldset`、`legend` の余白
    - `html` の `tab-size: 4` と `-webkit-tap-highlight-color: transparent`
    - `button`、`input`、`select`、`optgroup`、`textarea` の `opacity: 1`
  - `hr` の初期化は、`apps/web` と `apps/playground` が `hr` を使わないので持たない。
  - `pre` の `margin` と、`border` のデフォルトの `solid` は持たない。`<pre>` と枠線を引く規則は、使う `*.module.css` が `margin: 0` と線の種類を書く。
  - 動きを減らす設定（`data-motion` と `::backdrop` を含む `!important`）は、層の中で優先順が逆転するのを避けるため、層の外（末尾）に持つ。
  - `@layer base` は Tailwind CSS v4 の preflight と同じ層なので、`*.module.css` とユーティリティを上書きしない。
- Storybook の `packages/ui/.storybook/preview.css` は、`@import "tailwindcss"`、`fonts.css`、`theme.css` を読み、自分の規則は `--app-…` で書く。`base.css` は読まない。
  - `theme.css` が `app.gen.css`、`app-dark.css`、`focus.css`、`effects.css` を読むので、`*.module.css` で書く story と MDX は `--app-…` と輪をそのまま使える。
  - `Shape.test.tsx` と `Shape.forced-colors.test.tsx` は、`theme.css` の `band` と `stitch` の描画を確認する。Storybook が使うので、`theme.css` は段階 5 まで残り、`preview.css` は `tailwindcss` と `theme.css` を外さない。
  - `base.css` は `h1`〜`h6` に `font-family` を指定するので、Tailwind の preflight と混在する Docs のページでは読まない。初期化は preflight が担う。
  - `Shape.stories.tsx` と `余白と区切りと重なり.mdx` の `band` と `stitch` は、`theme.css` の描画を見せる見本なので Tailwind のユーティリティのまま残す。段階 5 で `theme.css` と一緒に見本を替える。
- CodeMirror のエディタは、押して入っても `:focus-visible` が真になるので、`useEditorFocusOrigin` が付ける `data-editor-focus` がキーの操作のときだけ輪を引く。
  - 輪は、エディタを囲む要素の `data-focus-ring="editor"` と、ペインの包みの `data-focus-ring="editor-inset"`（`::after` の内側の輪）で受ける。
  - 輪を引くのは `apps/playground/src/playground.css` で、共有の輪と同じ形にする。FOCUS-ONE の輪の置き場としては、`base.css` と `focus.css` に続く 3 つ目である。
  - CodeMirror の検索パネルなどが書く要素には `data-focus-ring` を付けられない。
  - そのため、`extensions.ts` の `EditorView.theme` が `--app-color-focus` で同じ形を書く。
- `*.module.css` は `fvsa/layer-dependencies` で、ほかの feature の `*.module.css` を import すると TypeScript と同じ規則で止まる。同じ feature の `*.view.tsx` などが自分の `*.module.css` を import するのは通る。`requireRoles` は `false` のままである。

## 状態の書き方

**基準値と状態の上書きは同じ層に置く**。基準値だけを markup へ移すと、utility が層の上で状態の規則に勝つ。  
`apps/web` と `apps/playground` は CSS Modules の選択子で書く。
次の表の markup のバリアントは、Tailwind CSS で書く Storybook に限り、段階 5 までの書き方である。

| 状態の出どころ                        | CSS の選択子の例                          | markup                                     |
| ------------------------------------- | ----------------------------------------- | ------------------------------------------ |
| 要素自身の `data-*` 属性              | `.steps__mark[data-state="done"]`         | `data-[state=done]:...`                    |
| 要素自身の `aria-current`             | `.steps__link[aria-current]`              | `aria-[current]:...`                       |
| 親の状態                              | `.steps__link[aria-current] .steps__text` | 親に `group`、子に `group-aria-[current]:` |
| 離れた祖先の `data-*` 属性            | `[data-open="false"]` の子孫              | `[[data-open=false]_&]:...`                |
| `<dialog>` と `<details>` の `[open]` | `.sheet[open]`                            | `open:...`                                 |
| ページの中のほかの要素の有無          | `body:has([data-side]) .foot`             | `[body:has([data-side])_&]:...`            |

- `aria-current` の有無で当てるときは `aria-[current]:` を使う。組み込みの `aria-current:` は `[aria-current="true"]` に当たり、手順の現在地 `aria-current="step"` に当たらない。
- `<dialog>` に `display` を当てるときは `[open]` に限定する。限定しないと UA のデフォルトの `dialog:not([open]) { display: none }` に勝ち、閉じた窓が出る。

## 当たり判定

押せる領域は 44×44 CSS px 以上（WCAG 2.2 AAA 2.5.5）を基準とする。  
例外（`Link`、コードを動かす画面のマウス操作など）とテスト方法は [packages/ui/DESIGN.md の「アクセシビリティ」](../../packages/ui/DESIGN.md#アクセシビリティ) にある。

- 触る端末だけで寸法を変えるときは、`apps/web` と `apps/playground` では `@media (pointer: coarse)` で書く。`pointer-coarse:` は、段階 5 までの Storybook に限る。
- 押せる範囲を疑似要素で広げるユーティリティはサイト共通 CSS に持たず、`packages/ui` のコンポーネントが持つ。

## DESIGN.md と check:raw-values の除外理由

`DESIGN.md` の原則 `COLOR-TOKEN` は `pnpm run check:raw-values`（`scripts/check-raw-values.mts`）で検査し、次だけを除外する。

- `EXCLUDES` の `packages/ui/src/tokens`: トークン定義そのものを置く場所であるため。
- `EXCLUDES` の `apps/web/src/features/garden-scene/scene-colors.logic.ts` とそのテスト: トップの庭の場面の色はトークン対象外である。
  - 対象外の範囲は `packages/ui/DesignDoc.md` の Scope にあり、テストも混色式を色の値で確認するため除外する。
- 行ごとの `design-system-allow`（トップの庭の場面のコードで three の `new Color(` を呼ぶ 3 行）: 色の関数 `color(` と同形に見えるが three のコンストラクタである。色の値を直書きしていないため除外する。
- `<style>` への直書き例外（`InkBackground.astro`、`InkVeil.astro`、`InkGate.astro`）の根拠は [packages/ui/DESIGN.md の「画面を作るときの原則」](../../packages/ui/DESIGN.md#画面を作るときの原則) にある。
