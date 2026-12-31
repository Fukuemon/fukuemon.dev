# トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する

## 決定

- トップの合否は `pnpm run measure:top` で、GPU を Metal、スロットリングを simulate にして 5 回計測した中央値で判定する。
- 庭を表示するトップでも庭を表示しないトップ（`--visit reduced-motion`）でも、合否には FCP と LCP が同じ値の回（`lcpIsFcp`）を含む全ての回の中央値を使う。

## 理由（Why）

- 多くの訪問者が GPU で WebGL の庭を描画するため、CPU 描画（SwiftShader）ではなく Metal の GPU で計測するほうが実態に近い。
- simulate は Lighthouse のデフォルト条件であり、PageSpeed Insights でも同じ枠組みで再計測できる。
- 実際の表示でも本文が最初に表示されて LCP になるため、`lcpIsFcp` の回は LCP の推定を誤った回に当たらない。

## 捨てた案とトレードオフ

- **不採用案**: SwiftShader と simulate の組み合わせで計測する案は、GPU を使わない CPU 描画の数値になり、実態と離れるため採用しない。
- **不採用案**: `devtools` のスロットリングだけで合否を決める案は、PageSpeed Insights と計測方法が異なるため採用しない。
- **不採用案**: `lcpIsFcp` の回を除いて中央値を取る案は、実際の表示どおりの回が判定から外れるため採用しない。
- **受け入れた制約**: Metal を使うため macOS 上でしか合否を計測できず、GPU を使えない端末の描画時間は合否の対象外になる。

## 見直す条件

- 庭の WebGL 表示を廃止し、GPU 描画の計測が不要になったとき。
- Lighthouse やブラウザ環境が変わり、simulate の LCP が実際の表示と合わなくなるか、GPU 条件の前提が成り立たなくなったとき。

## 関連

- [fukuemon.dev PRD](../../../docs/PRD.md)
- [トップ性能計測・環境条件・必須テスト](../../../context/testing/performance.md)
- [サイト（apps/web）](../DesignDoc.md)
- [sumi-gate-and-garden](sumi-gate-and-garden.md)
- [ink-gate-svg-on-first-visit](ink-gate-svg-on-first-visit.md)
