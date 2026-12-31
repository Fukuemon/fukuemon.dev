---
type: context
title: コードと文書の規約
description: コンポーネントの命名とコメント原則、React の書き方、記事・スタイリング・チェック・ADR の各下位文書へのポインタ
status: stable
governs:
  - package.json
  - lefthook.yml
  - oxlint.config.ts
  - .oxfmtrc.jsonc
  - packages/config/
verified_commit: 356ef733
---

# コードと文書の規約

lint で検出できる規則はここに書かない。  
話題ごとの規約と自動チェックの詳細は、次の下位文書に分ける。

- [記事と .astro の規約](conventions/articles.md): `.astro` の命名と `<script>` 制約、Oxfmt 非対応ファイルの方針、記事原稿の書き方
- [層と置き場](conventions/code-layers.md): apps/web と apps/playground の配置先、組み立ての場所、層の責務と参照してよい向き、役割ファイルの名前の形、fvsa-rule.mjs に渡す値と規則を外す対象、共有の層へ移す基準
- [スタイリングの規約](conventions/styling.md): サイト共通 CSS、`:where()` と `data-*` の状態記述、当たり判定、`DESIGN.md` と `check:raw-values` の除外理由
- [共有設定とチェックの規約](conventions/checks.md): 共有設定、チェックの実行点、既存シェルスクリプトの位置付け、自動チェックの除外と抑制理由
- [命名の規約](conventions/naming.md): ファイル名の形、形に合わないファイルの例外、問い合わせ関数の動詞
- [ADR の規約](conventions/adr.md): 無番号ファイル名、2 列の索引、5 セクション書式、単位の ADR、更新と廃止

## Naming

- コンポーネント名は「何の」「動作」「UI 要素」の順で組み立てる（例: `ContentTable`、`KindTabs`、`StepList`、`ArtBand`）。
- 状態を名前に入れず、props で表す。`ActiveTab` も `TabActive` も使わない。
- 識別子、型名、API 名は原語のまま使う。
- 名前を変える変更では、ユーザーに見える文字列リテラルを変えない。
  - 文言は観測できる契約でありテストで固定しているため、文言の変更は別の変更として分ける。

## Comments

情報の配置先は次のとおり分け、コードから読み取れることをコメントに転記しない。

- コードは、どう実現しているか（How）を表す。
- テストコードは、何が成り立つべきか（What）を表す。
- コミットと pull request には、なぜその変更をしたか（Why）を書く。
- コード内のコメントには、なぜ別の手段を採用しなかったか（Why not）を書く。
- 関数と型の doc コメントには、何をするものか（What）を書く。

実装の行コメント（`//`）は、ライセンス表記、`constraint:`、`limit:` のどれかで始める。  
書き出しの細かい規則はスキル `write-comments` にある。  
コード内のコメントには `constraint:` か `limit:` で Why not を書き、該当する ADR へのリンクを添える。  
このリポジトリの典型例は、`contentId` を Astro の `id` に載せない理由と、関係に `reference()` を使わない理由の 2 つ。

`pnpm run check:comment-openings` がマージ先との差分で追加した `//` の行コメントの書き出しを検査し、CI でも同じ検査を実行する。  
対象は TypeScript、JavaScript、Go であり、ブロックコメントは検査しない。

次の内容はコメントに書かず、理由を残すときのリンク先は `docs/adr/`、`context/`、feature の Design Doc に限る。

- コードを言い換えただけの行や、型を繰り返すだけの doc コメント
- 変更の経緯と Issue 番号（コミットと ADR が持つ）
- spec と Issue の引用（spec は Issue を閉じるときに消える作業文書であり、リンクが切れるため）

## Documents

- 文書、コミット、pull request は日本語で書く。
- 「見た目」と「スタイリング」を分ける。どう見えるかが主題なら「見た目」、どう指定するかが主題なら「スタイリング」と書く。
- 組版の専門語（版面、罫、縦組み、縦中横）は平易な語に言い換えずに使う。
- 比喩と省略に寄った言い回しを使わない。使わない語と言い換えは `prh.yml` に置く。
- 記事原稿と `.astro` の規則は [記事と .astro の規約](conventions/articles.md) に、ADR の規則は [ADR の規約](conventions/adr.md) にある。

## Styling

`apps/web` のサイト共通 CSS、`:where()` と状態記述、当たり判定、`DESIGN.md` と `check:raw-values` の除外理由は [スタイリングの規約](conventions/styling.md) にある。

## React

React の誤りのうち lint で検出できるものは `oxlint.config.ts` に任せ、lint で検出できない次の書き方を守る。

- props が変わったときに state を初期値に戻すのは `key` で行い、Effect 内の `setState` で戻さない。
- 利用者の操作で起きる処理はイベントハンドラに書き、Effect に書かない。
- 外部 store の購読には `useSyncExternalStore` を使う。
- Effect 内で最新の props を読むだけの処理は `useEffectEvent` に分け、依存配列に入れない。
- 端末の値（`localStorage`、端末の日付、画面の幅）で描画する island は、`useSyncExternalStore` の第 3 引数にサーバー描画用の値を渡すか、`client:only` でサーバー描画を外す。
  - マウント後の Effect での `setState` による再描画はちらつくため使わない。

## Shared Configuration

共有設定の配置先、チェックの実行点、既存シェルスクリプトの位置付けは [共有設定とチェックの規約](conventions/checks.md#shared-configuration) にある。

## Check Exclusions

自動チェックの除外理由と行ごとの抑制一覧は [共有設定とチェックの規約](conventions/checks.md#check-exclusions) にある。
