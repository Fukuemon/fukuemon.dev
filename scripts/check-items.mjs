/**
 * `pnpm run check` の項目の一覧。端末と CI（.github/workflows/check.yml）の両方がここから実行する。
 * 項目を足すときは `items` に足し、CI で動かすジョブを `job` に書く。端末では上から順に実行する。
 * `base` の付いた項目は、CI では `CHECK_BASE` との差分だけを調べる（`scripts/run-check.mjs`）。
 */
export const items = [
  // constraint: サンプルの依存をここの npm ci が入れるので、型を読む lint より前に置く
  { script: "check:materials", job: "static" },
  { script: "lint", job: "static" },
  { script: "lint:e2e", job: "static" },
  { script: "typecheck", job: "static" },
  { script: "knip", job: "static" },
  { script: "check:doctor", job: "static", base: true },
  { script: "check:similarity", job: "static" },
  { script: "check:contrast", job: "static" },
  { script: "check:raw-values", job: "static" },
  { script: "check:css-modules", job: "static" },
  { script: "check:tokens", job: "static" },
  { script: "check:art", job: "static" },
  { script: "check:worker-name", job: "static" },
  { script: "check:unkernel-materials", job: "static" },
  { script: "check:closed-urls", job: "static" },
  { script: "check:closed-workers-dev", job: "static" },
  { script: "test", job: "test" },
  { script: "test:ui", job: "test" },
  { script: "build", job: "build" },
  { script: "check:garden-bundle", job: "build" },
  { script: "check:worker-imports", job: "build" },
  { script: "test:garden", job: "garden" },
  { script: "check:deploy", job: "build" },
  // constraint: apps/web/dist を本番向けに作り直すので、dist を読む項目より後に置く
  { script: "check:sample-content", job: "build" },
];

/**
 * CI のジョブ。
 * - `requires`: 項目より先に実行する、ほかのジョブの項目
 * - `apm`: apm の配置先のスキルを読むか
 * - `playwright`: chromium を入れる package
 * - `shards`: テストを分ける数。分けた番号は、ジョブの項目の引数に渡す
 */
export const jobs = {
  static: { apm: true },
  test: { playwright: "@fukuemon/ui" },
  build: { apm: true },
  garden: { apm: true, requires: ["build"], playwright: "@fukuemon/web", shards: 6 },
};
