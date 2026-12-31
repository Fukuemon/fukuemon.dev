# 品質のチェックに react-doctor、knip、similarity-ts を採り、Bun と Biome を採らない

## 決定

- React の診断に react-doctor、未使用コードと未使用依存の検出に knip、重複コードの検出に similarity-ts を使う。
- lint と format には Oxlint と Oxfmt を使い、Bun と Biome は採用しない。
- similarity-ts が無い環境では、チェックを通過したとは扱わない。

## 理由（Why）

- 運営者が 1 名でレビューによる職務分離が成り立たないため、規約を自動チェックで確認する。
- package を分けた monorepo では、使われない export と依存が溜まりやすい。
- similarity-ts は npm 以外のバイナリのため、入っていない環境ではチェックが実行されないまま終了する可能性がある。

## 捨てた案とトレードオフ

- **不採用案**: Bun は pnpm workspace の monorepo にする決定と衝突するため採用しない。
- **不採用案**: Biome は Oxlint と Oxfmt と役割が重なるため採用しない。
- **不採用案**: Oxlint と Oxfmt だけで済ませる案は、使われない export と依存、React 固有の誤りを検出できないため採用しない。
- **受け入れた制約**: react-doctor は 1.0 未満でルールが変わる可能性があるため、依存に入れずに `npx` でバージョンを固定して実行する。

## 見直す条件

- Oxlint か Oxfmt が、knip、react-doctor、similarity-ts の役割を持つようになったとき。
- pnpm workspace の monorepo をやめるとき。

## 関連

- [技術スタック](../../context/tech-stack.md)
- [共有設定とチェックの規約](../../context/conventions/checks.md)
- [pnpm-workspace-monorepo](pnpm-workspace-monorepo.md)
- [pin-tools-with-mise](pin-tools-with-mise.md)
