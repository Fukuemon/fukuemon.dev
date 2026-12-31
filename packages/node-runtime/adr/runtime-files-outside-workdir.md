# 実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す

## 決定

- preload、DB 中継スクリプト、ポート URL ファイルなど実行環境が追加するファイルは、作業ディレクトリの外の `/tmp` 配下に置く。
- 起動コマンドのプロセスとシェルには、役割ごとの preload を `--require <絶対パス>` で並べた `NODE_OPTIONS` を渡す。
- `startScript` で実行環境自身が起動する内部プロセスには、`NODE_OPTIONS` と環境変数を渡さない。
- ポート URL ファイルのパスは環境変数 `PLAYGROUND_PORTS_FILE` で渡し、訪問者のコードはその環境変数から読み込む。

## 理由（Why）

- 訪問者のファイルツリーと作業ディレクトリに実行環境由来のファイルを混ぜず、IndexedDB への保存対象からも外せる。
- `NODE_OPTIONS` を使うと、起動コマンドを書き換えずに `npm run` 経由の `node` やシェルからの実行にも preload が適用される。
- preload を役割ごとに分けておけば、DB を使わないプロジェクトへ `keep-alive` の preload を付けずに済む。

## 捨てた案とトレードオフ

- **不採用案**: 作業ディレクトリの中に置いて保存対象から除外する案は、`ls` への露出や訪問者による誤削除、除外規則の増加を招くため採用しない。
- **不採用案**: 起動コマンドを `node -r` へ書き換える案は、シェルから実行するコマンドや `npm run` が起動する子プロセスに preload が渡らないため採用しない。
- **受け入れた制約**: 訪問者が `ls /tmp` を実行するとファイルが見え、ターミナルで `NODE_OPTIONS` を上書きすると記録用の preload が外れる。

## 見直す条件

- preload や中継プロセスを用いずに HTTP とコンソールの記録や DB 中継を実装できる実行環境へ移行するとき。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [実行環境のつなぎ](../../runtime-bridge/DesignDoc.md)
- [node-runtime-with-unkernel](node-runtime-with-unkernel.md)
- [record-http-and-console](../../../docs/adr/record-http-and-console.md)
- [shared-pglite](../../../docs/adr/shared-pglite.md)
- 出典: [Node.js: Command-line API](https://nodejs.org/api/cli.html#node_optionsoptions)
