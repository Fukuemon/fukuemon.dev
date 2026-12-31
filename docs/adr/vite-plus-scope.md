# Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う

## 決定

- Vite+ は `apps/web` の build キャッシュ、`apps/playground` の dev・build・preview、`packages/ui` の test にだけ使う。
- Astro の dev と build を `vp dev` と `vp build` で置き換えない。
- lint、format、install、その他のチェックは、pnpm の script から devDependencies のツールを直接呼び出す。
- CI ではタスクのキャッシュを run をまたいで持ち越さない。

## 理由（Why）

- Vite+ には Astro の dev と build を外側から駆動する方法がない。
- チェックが誤ってキャッシュにヒットすると、実行されないまま通過したことになる。
- `apps/web` の build は、入力から `.astro/` と `dist/` を除外するために `apps/web/vite.config.ts` のタスクとして定義する。

## 捨てた案とトレードオフ

- **不採用案**: lint、format、test を Vite+ 同梱のツールに統一する案は、Oxlint と Oxfmt の設定を `vite.config.ts` に移し、lefthook と CI も変更することになるため採用しない。
- **不採用案**: CI で `setup-vp` を使ってキャッシュを持ち越す案は、`setup-vp` が Node.js をインストールして mise と重複し、持ち越しの手順が experimental のため採用しない。
- **受け入れた制約**: `vp` がない環境では `apps/web` の `pnpm run build` が動かない。

## 見直す条件

- `apps/web` の原稿か `packages/ui` のトークンを変更しても build のキャッシュが無効化されないと分かったとき。
- Vite+ が Astro の dev と build を駆動できるようになったとき。

## 関連

- [Vite+ の取り決め](../../context/tech-stack/vite-plus.md)
- [apps/web/vite.config.ts](../../apps/web/vite.config.ts)
- [pin-tools-with-mise](pin-tools-with-mise.md)
- [quality-tools](quality-tools.md)
