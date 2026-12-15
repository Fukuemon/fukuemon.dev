# ツールのバージョンを mise で固定する

## 決定

- apm、Node.js、Go、uv、similarity-ts のバージョンを `mise.toml` で固定し、CI と手元は同じ `mise.toml` からツールを入れる。
- Node.js のバージョンは Vite+ の `vp env` で固定しない。

## 理由（Why）

- apm が配置するスキルとフックを CI の文書のチェックも使うので、apm のバージョンが CI と手元で違うと配置されるファイルが食い違う。
- ほかのリポジトリと、ツールを入れる手順をそろえる。
- `vp env` は global の CLI にだけあり、devDependencies の `vite-plus` からは使えない。

## 捨てた案とトレードオフ

- **不採用案:** Node.js を `vp env` で固定する案は、apm、uv、similarity-ts が mise に残り、バージョンを管理する手段が 2 つになるので採らない。
- **不採用案:** Node.js の下限を `package.json` の `engines` だけで示す案は、バージョンを固定できず apm も固定できないので採らない。
- **受け入れた制約:** mise と Vite+ の `vp env` は、Node.js のバージョンを固定する役割が重なる。

## 見直す条件

- apm で配置するスキルとフックを使わなくなったとき。
- `vp env` が devDependencies の `vite-plus` から使え、mise が固定するほかのツールも管理できるようになったとき。

## 関連

- [mise.toml](../../mise.toml)
- [技術スタック](../../context/tech-stack.md)
- [vite-plus-scope](vite-plus-scope.md)
- [CONTRIBUTING.md](../../CONTRIBUTING.md#prerequisites)
