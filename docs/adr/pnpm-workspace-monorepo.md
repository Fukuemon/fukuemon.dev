# pnpm workspace の monorepo にし、package の境界を最初から物理的に分ける

## 決定

- アプリと共有のコードを pnpm workspace の package に分け、境界は後で切り出さずに最初から物理的に分ける。
- `packages/` に package を足すのは、2 つ以上の消費者が実在するときか、消費する側と別の理由で変わるときに限る。

## 理由（Why）

- 1 つの package のままだと、Content Model を Astro から独立させる規約を lint でしか守れず、違反が動いてしまう形で入る。
- package に分ければ、境界の違反が依存の解決の失敗として現れ、build が止まる。
- 運営者が 1 名でレビューによる職務の分離が成り立たないので、規約を実行の仕組みが拒否する形で守る。

## 捨てた案とトレードオフ

- **不採用案:** 1 つの package で始めて後から workspace にする案は、同じ package では Astro の依存が常に解決できるので、Content Model を Astro なしでテストできることを確認できない。
- **不採用案:** package を切り出す条件を 2 つ以上の消費者が実在することだけにする案は、消費者が 1 つの `packages/content-model` と実行環境の package が条件に合わない。
- **受け入れた制約:** package.json が package の数だけ増え、作り始めの手数が増える。

## 見直す条件

- Content Model を Astro から独立させる規約を、package の依存の宣言のほかの仕組みで止められるようになったとき。

## 関連

- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [コードベースの境界と依存規約](../../context/codebase/boundaries.md)
- [Content Model](../../packages/content-model/DesignDoc.md)
- [quality-tools](quality-tools.md)
- [pnpm-workspace.yaml](../../pnpm-workspace.yaml)
