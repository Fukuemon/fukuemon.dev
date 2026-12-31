# pnpm workspace の monorepo にし、package の境界を最初から物理的に分ける

## 決定

- アプリと共有コードを pnpm workspace の package に分け、境界は後で切り出さずに最初から物理的に分ける。
- `packages/` に package を追加するのは、利用側が 2 つ以上実在するときか、利用側と別の理由で変更されるときに限る。

## 理由（Why）

- 1 つの package のままだと、Content Model を Astro から独立させる規約を lint でしか守れず、違反したコードが動作する形で混入する。
- package に分ければ、境界の違反で依存の解決に失敗し、build が止まる。
- 運営者が 1 名でレビューによる職務分離が成り立たないため、規約の違反を実行の仕組みで止める。

## 捨てた案とトレードオフ

- **不採用案**: 1 つの package で始めて後から workspace にする案は、同じ package では Astro の依存が常に解決でき、Content Model を Astro なしでテストできるか確認できないため採用しない。
- **不採用案**: package を切り出す条件を「利用側が 2 つ以上実在すること」だけにする案は、利用側が 1 つの `packages/content-model` と実行環境の package が条件に合わないため採用しない。
- **受け入れた制約**: package.json が package の数だけ増え、作り始めの手間が増える。

## 見直す条件

- Content Model を Astro から独立させる規約の違反を、package の依存宣言とは別の仕組みで止められるようになったとき。

## 関連

- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [コードベースの境界と依存規約](../../context/codebase/boundaries.md)
- [Content Model](../../packages/content-model/DesignDoc.md)
- [quality-tools](quality-tools.md)
- [pnpm-workspace.yaml](../../pnpm-workspace.yaml)
