# Node の実行環境をページを開いたときに起動し、npm install は入っている依存がロックファイルと一致すると判定できないときだけ、起動のコマンドは保存したファイルが無いときだけ自動で実行する

## 決定

- Node の実行環境はページを開いたときに起動する。
- 起動のたびに、作業ディレクトリの `package.json` と `package-lock.json` を、入っている依存の記録 `node_modules/.package-lock.json` と比べる。
- 比べた結果が一致するときは、自動の `npm install` を省く。
- `package.json` に `overrides` か `workspaces` があるときは、省かずに `npm install --ignore-scripts` を自動で実行する。
- 一致しないとき、どれかが無いか読めないときは、`npm install --ignore-scripts` を自動で実行する。
- 設定の起動コマンドは保存したファイルが無いときだけ自動で実行し、起動し直した後と再訪のときは自動で実行しない。
- トップレベルでページを開いたときは、訪問者がツールのページを開いたこと自体を起動への操作とみなす。

## 理由（Why）

- 初めて開いた訪問者はボタンを押さずに待つだけで動作中の画面を見られる。
- 依存を入れた `node_modules` を持つイメージで起動するときは、`npm install` を省くと起動が短くなる。
- イメージの `node_modules` には追加で入れたパッケージが重なるので、イメージの版の ID ではなく、今入っている依存の記録と比べる。
- `package.json` だけを編集するとロックファイルは古いままなので、依存の宣言もロックファイルの記録と比べる。
- `overrides` と `workspaces` の編集は、依存の宣言と記録の比較に現れないまま、入れるパッケージを変える。
- 再訪や起動し直しのときに起動コマンドを自動で動かすと、訪問者が書きかけたコードを開いただけで実行してしまう。

## 捨てた案とトレードオフ

- **不採用案:** `npm install` を毎回実行する案は、依存を入れたイメージの起動でも待ち時間が増えるので採らない。
- **不採用案:** 起点の JSON の `nmId` が持つロックファイルのハッシュと比べる案は、実行環境の型を足すうえに、追加で入れたパッケージが消えたことを見分けられないので採らない。
- **不採用案:** トップレベルでも実行ボタンを押してから起動する案は、ツールのページを開いた訪問者に余分な操作を強いるので採らない。
- **不採用案:** 再訪のときも起動コマンドを自動で実行する案は、無限ループなど訪問者が書きかけたコードを開いただけで動かすので採らない。
- **受け入れた制約:** ロックファイルを持たないプロジェクトの初回の訪問では、`npm install` を省けない。
- **受け入れた制約:** `overrides` か `workspaces` を持つ `package.json` では、依存が変わっていなくても `npm install` を省けない。
- **受け入れた制約:** `package.json` から `overrides` か `workspaces` を消しても検出せず `npm install` を省くので、依存を入れ直すには訪問者が端末で `npm install` を実行する。
- **受け入れた制約:** 自動の `npm install` は依存の `postinstall` などのスクリプトを実行しないので、スクリプトが要る依存は動かないことがある。
- **受け入れた制約:** `node_modules` の中のファイルを直接消したり書き換えたりしても、入っている依存の記録は変わらず、`npm install` を省くので、訪問者は端末で `npm install` を実行して直す。
- **受け入れた制約:** トップレベルで開くと操作前に StackBlitz への通信が発生し、再訪のときは訪問者が実行ボタンを押すまで起動コマンドが動かない。

## 見直す条件

- npm が `node_modules/.package-lock.json` を書かなくなるか、形を変えたとき。
- `postinstall` などのスクリプトが要る依存を、記事やプレイグラウンドで使うとき。
- 記事やプレイグラウンドで、起動前の確認操作を訪問者に求める方針へ変えたとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../../../docs/design/features/playground-code/DesignDoc.md)
- [node-runtime-with-unkernel](../../../packages/node-runtime/adr/node-runtime-with-unkernel.md)
- [save-visitor-files](save-visitor-files.md)
- [restart-with-current-files](restart-with-current-files.md)
- [webcontainers-license](../../../docs/adr/webcontainers-license.md)
