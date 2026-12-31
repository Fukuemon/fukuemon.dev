# @fukuemon/config

workspace の package が共有する tsconfig を持つ。  
構成と制約は [Design Doc](DesignDoc.md) にある。

## 使い方

package の `devDependencies` に `"@fukuemon/config": "workspace:*"` を追加し、package の `tsconfig.json` で `extends` する。

```json
{
  "extends": "@fukuemon/config/tsconfig/base.json"
}
```

package に必要な設定（`include`、`lib`、`types` など）は、package の `tsconfig.json` に追加する。
