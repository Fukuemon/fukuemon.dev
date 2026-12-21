---
type: context
title: 命名の規約
description: ファイル名の形と、PascalCase と kebab-case に当てはまらないファイルの例外、問い合わせの関数の動詞の使い分け
status: stable
governs:
  - apps/web/src/
  - apps/playground/src/
  - packages/ui/src/
  - packages/go-runtime/src/worker/vendor/
verified_commit: 79ae209e
---

# 命名の規約

コンポーネントの名前の組み方は [コードと文書の規約](../conventions.md#naming) にある。
役割ファイルの名前の形は [層と置き場](../codebase/fvsa.md#role-files) にある。

## File Names

- コンポーネントの `.tsx` は PascalCase、hook は camelCase、それ以外の `.ts` は kebab-case にする。
- JSX を返す宣言を持つ `.tsx` は、コンポーネントでなくても PascalCase にする。例は `ConsoleValue.tsx`。
- `packages/ui` が `package.json` の `exports` で公開するファイルも、同じ形にする。例は `button-class-name.ts` と `ios-viewport.ts`。

### Exceptions

次のファイルは、形に合わなくても改名しない。

| 対象                       | 例                                                                                                 | 理由                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Vite のエントリー          | `apps/playground/src/app/main.tsx`                                                                 | `apps/playground/code/index.html` が `main.tsx` の名前で読み込む                |
| hook のテスト              | `useToolbar.test.tsx`                                                                              | テスト対象の hook の名前をそのまま使う                                          |
| テストと fixture の `.tsx` | `packages/ui/src/test/touch-targets.coarse.test.tsx`、`packages/ui/src/case/ToolPane/fixtures.tsx` | 副接尾辞付きのテストと、複数の宣言を持つ fixture で、コンポーネントでない       |
| Astro のルート             | `apps/web/src/pages/` の `.astro`                                                                  | ファイルの名前が URL になる。動的ルートは `[...slug].astro` と `[series].astro` |
| 外部の写し                 | `packages/go-runtime/src/worker/vendor/wasm_exec.d.ts`                                             | Go の配布物の名前に合わせる                                                     |

## Query Verbs

問い合わせの関数の動詞は、次の意味で使う。

| 動詞    | 返すもの                                    |
| ------- | ------------------------------------------- |
| `list`  | 0 件以上の配列。空は正常                    |
| `find`  | 0 件か 1 件。見つからないときは `undefined` |
| `fetch` | 外部との通信そのものが契約に含まれる        |
| `get`   | 1 件が必ずある。無ければ失敗する            |

- `getStaticPaths` は Astro が決めた名前で、書き出すパスの配列を返す。改名しない。
- 実行環境のサンプルのコードに含まれる `findBook` と `fetchNotes` は、訪問者に見せるコードの一部で、この表に従わない。
