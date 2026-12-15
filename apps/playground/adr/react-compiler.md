# React Compiler を apps/playground にだけ入れる

## 決定

- React Compiler は `apps/playground` のビルドにだけ入れ、`apps/web` のビルドと `packages/ui` の Storybook とテストには入れない。
- `apps/playground` のコードには `memo`、`useMemo`、`useCallback` を書かず、計測して遅いと分かったときだけ使う。

## 理由（Why）

- プレイグラウンドはエディタ、端末、HTTP の一覧など更新の多いペインを持ち、ビルド時の自動メモ化の効果が大きい。
- `apps/web` は React の island が少なく効果が小さい一方、`packages/ui` のコンポーネントは React Compiler が無くても動く形に保てる。

## 捨てた案とトレードオフ

- **不採用案:** React Compiler を入れない案は、更新の多いペインで再描画を抑えるたびに手でメモ化を書くことになるので採らない。
- **不採用案:** `apps/web` と `packages/ui` にも入れる案は、`apps/web` での効果が小さく、`packages/ui` の Storybook とテストにまで Babel の変換を広げるので採らない。
- **受け入れた制約:** `apps/playground` のビルドに Babel の変換が加わり、カタログとプレイグラウンドの間で `@fukuemon/ui` の再描画の回数が異なる。

## 見直す条件

- `apps/web` に更新の多い React の island が増え、ビルド時のメモ化が要るようになったとき。
- Babel の変換によるビルド時間の増加や、React の規則外のコードでのメモ化外れが問題になったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [技術スタック](../../../context/tech-stack.md)
- [vite-react-app](vite-react-app.md)
- 出典: [React Compiler](https://react.dev/learn/react-compiler/introduction)
