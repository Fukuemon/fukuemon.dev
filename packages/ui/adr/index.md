# packages/ui の ADR の索引

## コンポーネントとトークン

| ADR                                                                         | 決定                                                                                                                                          |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [components-and-catalog](components-and-catalog.md)                         | packages/ui に Base と Case の React のコンポーネントを置き、packages/ui の Storybook をカタログにする                                        |
| [tokens-of-fukuemon-dev](tokens-of-fukuemon-dev.md)                         | トークンを DTCG の JSON で 2 層に持ち、Style Dictionary（build-tokens-css.mts）で CSS を生成して stylelint と check-raw-values で原則を止める |
| [token-values](token-values.md)                                             | プリミティブトークンの基本色を和紙と濃紺の独自値にし、書体の太さと文字の大きさと行高は DADS の値を基にする                                    |
| [code-colors-from-tokens](code-colors-from-tokens.md)                       | コードの色を、セマンティックトークンから生成したテーマで、コードブロック、エディタ、端末に配る                                                |
| [floating-toast-and-anchored-notice](floating-toast-and-anchored-notice.md) | 通知は種類ごとの件数のボタンに集め、押すと開く「お知らせ」の面と、下端の上に浮く Toast で伝える                                               |

## 形と動き

| ADR                                                     | 決定                                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [radius-shadow-and-stitch](radius-shadow-and-stitch.md) | 操作できる要素と重なる面の角を 4px で丸め、浮く操作の面と引き上がる面には透過ガラスと専用の角丸と影を例外として使う |
| [brush-line-motion](brush-line-motion.md)               | 罫を引く動きを筆の線にする                                                                                          |
| [hover-surface-on-raised](hover-surface-on-raised.md)   | 重なる面の上の hover の面に、セマンティックトークン surface-raised-subtle を足す                                    |

## フォーカスとハイコントラスト

| ADR                                                                             | 決定                                                                                                           |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [sumi-focus-ring](sumi-focus-ring.md)                                           | フォーカスの表示を、要素から 2px 離した墨の 2px の 1 重の輪にする                                              |
| [inset-focus-ring](inset-focus-ring.md)                                         | コードを動かす画面の詰めたペイン、木の行の中の名前の欄、SplitPane の仕切りで、フォーカスの輪を要素の内側に引く |
| [solid-tab-indicator-in-forced-colors](solid-tab-indicator-in-forced-colors.md) | ハイコントラストのとき、選んだタブの下の罫を、筆の線の形でなく全幅の帯にする                                   |
