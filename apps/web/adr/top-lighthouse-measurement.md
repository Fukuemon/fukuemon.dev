# トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する

## 決定

- トップの合否は `pnpm run measure:top` で、GPU を Metal、スロットリングを simulate にして 5 回測った中央値で判定する。
- 庭を出すトップでは `lcpIsFcp` の回を除いた中央値を使い、除いた回が 3 回以上のときは 5 回を 1 度だけ測り直す。
- 庭を出さないトップ（`--visit reduced-motion`）は本文の描画が LCP になるため、`lcpIsFcp` の回を除かずに判定する。

## 理由（Why）

- 多くの訪問者が GPU で WebGL の庭を描くため、CPU 描画（SwiftShader）ではなく Metal の GPU で測るほうが実態に近い。
- simulate は Lighthouse のデフォルト条件であり、PageSpeed Insights でも同じ枠組みで測り直せる。
- 庭を出すトップで `lcpIsFcp` の回を除くと、FCP と同値を LCP と誤推定した試行による上振れを防げる。

## 捨てた案とトレードオフ

- **不採用案:** SwiftShader と simulate の組で測る案は、GPU を使わない CPU 描画の数値になり、5 回とも `lcpIsFcp` になって LCP を判定に使えないので採らない。
- **不採用案:** `devtools` のスロットリングだけで合否を決める案は、PageSpeed Insights と計測方法が異なるため採らない。
- **不採用案:** `lcpIsFcp` の回を除かずに中央値を取る案は、推定が外れた回で判定が甘い側へずれるので採らない。
- **受け入れた制約:** Metal を使うため macOS 上でしか合否を計測できず、GPU を使えない端末の描画時間は合否の対象外になる。

## 見直す条件

- 庭の WebGL 表示を廃止し、GPU 描画の計測が不要になったとき。
- Lighthouse やブラウザ環境が変わり、simulate での LCP 誤推定や GPU 条件の前提が成り立たなくなったとき。

## 関連

- [fukuemon.dev PRD](../../../docs/PRD.md)
- [トップ性能計測・環境条件・必須テスト](../../../context/testing/performance.md)
- [サイト（apps/web）](../DesignDoc.md)
- [sumi-gate-and-garden](sumi-gate-and-garden.md)
- [ink-gate-svg-on-first-visit](ink-gate-svg-on-first-visit.md)
