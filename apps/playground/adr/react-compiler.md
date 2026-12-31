# React Compiler を apps/playground にだけ入れる

## 決定

- React Compiler は `apps/playground` のビルドにだけ導入し、`apps/web` のビルドと `packages/ui` の Storybook・テストには導入しない。
- `apps/playground` のコードには `memo`、`useMemo`、`useCallback` を書かず、計測して遅いと分かったときだけ使う。

## 理由（Why）

- プレイグラウンドはエディタ、ターミナル、HTTP の一覧など更新の多いペインを持ち、ビルド時の自動メモ化の効果が大きい。
- `apps/web` は React の island が少なく効果が小さい一方、`packages/ui` のコンポーネントは React Compiler が無くても動く形に保てる。

## 捨てた案とトレードオフ

- **不採用案**: React Compiler を導入しない案は、更新の多いペインで再描画を抑えるたびに手動でメモ化を書くことになるため採用しない。
- **不採用案**: `apps/web` と `packages/ui` にも導入する案は、`apps/web` は island が少なく効果が小さく、`@astrojs/react` の `compiler` が試験的であるため採用しない。
- **受け入れた制約**: `apps/playground` のビルドに Babel の変換が加わり、カタログとプレイグラウンドの間で `@fukuemon/ui` の再描画回数が異なる。

## 見直す条件

- `apps/web` に更新の多い React の island が増え、ビルド時のメモ化が必要になったとき。
- Babel の変換によるビルド時間の増加や、React の規則外のコードでのメモ化外れが問題になったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [技術スタック](../../../context/tech-stack.md)
- [vite-react-app](vite-react-app.md)
- 出典: [React Compiler](https://react.dev/learn/react-compiler/introduction)
