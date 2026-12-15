# packages/node-runtime の ADR の索引

## Node の実行環境

| ADR                                                               | 決定                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [webcontainers](webcontainers.md)                                 | Node と npm の実行に WebContainers を使い、API を呼ぶコードを 1 つのモジュールに閉じる     |
| [runtime-files-outside-workdir](runtime-files-outside-workdir.md) | 実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す |
