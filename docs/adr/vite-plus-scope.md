# Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う

## 決定

- Vite+ は、`apps/web` の build のキャッシュ、`apps/playground` の dev と build と preview、`packages/ui` の test にだけ使う。
- Astro の dev と build を `vp dev` と `vp build` で置き換えない。
- lint、format、install、ほかのチェックは、pnpm の script から devDependencies のツールを直接呼ぶ。
- CI は、タスクのキャッシュを run をまたいで持ち越さない。

## 理由（Why）

- Vite+ には、Astro の dev と build を外側から駆動する方法がない。
- チェックがキャッシュに誤って当たると、実行されないまま通ったことになる。
- `apps/web` の build は、入力から `.astro/` と `dist/` を外すために、`apps/web/vite.config.ts` のタスクに置く。

## 捨てた案とトレードオフ

- **不採用案:** Turborepo は、Node.js と package manager の管理と同梱のツールが得られないので採らず、キャッシュの誤ヒットが分かったときの移り先として残す。
- **不採用案:** lint、format、test を Vite+ の同梱のツールに寄せる案は、Oxlint と Oxfmt の設定を `vite.config.ts` に移し、lefthook と CI も変えることになる。
- **不採用案:** CI で `setup-vp` を使ってキャッシュを持ち越す案は、`setup-vp` が Node.js を入れて mise と重なり、持ち越しの手順が experimental なので採らない。
- **受け入れた制約:** `vp` がない環境では、`apps/web` の `pnpm run build` が動かない。

## 見直す条件

- `apps/web` の原稿か `packages/ui` のトークンを変えても build のキャッシュが外れないと分かったとき。
- Vite+ が Astro の dev と build を駆動できるようになったとき。

## 関連

- [Vite+ の取り決め](../../context/tech-stack/vite-plus.md)
- [apps/web/vite.config.ts](../../apps/web/vite.config.ts)
- [pin-tools-with-mise](pin-tools-with-mise.md)
- [quality-tools](quality-tools.md)
