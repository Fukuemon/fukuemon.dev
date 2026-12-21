# packages/node-runtime の ADR の索引

## Node の実行環境

| ADR                                                               | 決定                                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [node-runtime-with-unkernel](node-runtime-with-unkernel.md)       | Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する                                                  |
| [runtime-files-outside-workdir](runtime-files-outside-workdir.md) | 実行環境が足すファイルを訪問者の作業ディレクトリの外に置き、preload を NODE_OPTIONS で渡す                      |
| [preview-on-sibling-origin](preview-on-sibling-origin.md)         | unkernel のプレビューを、ツールのページと同じサイトの別の origin に置き、その origin の Service Worker で受ける |
