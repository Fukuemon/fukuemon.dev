# apps/playground の ADR の索引

## アプリの構成と画面の状態

| ADR                                                                     | 決定                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [vite-react-app](vite-react-app.md)                                     | プレイグラウンドを Vite の React のアプリにする                                          |
| [code-screen-and-runtimes](code-screen-and-runtimes.md)                 | コードを動かすツールを /code/ の 1 つの画面にまとめ、使う実行環境を search params で選ぶ |
| [same-url-for-embed-and-top-level](same-url-for-embed-and-top-level.md) | 記事に埋め込むページとトップレベルで開くページを同じ URL にする                          |
| [screen-state-with-context](screen-state-with-context.md)               | コードの実行環境の画面の状態を props と Context で渡し、状態管理のライブラリを入れない   |
| [react-compiler](react-compiler.md)                                     | React Compiler を apps/playground にだけ入れる                                           |

## Node の実行環境と保存

| ADR                                                         | 決定                                                                                                                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [node-runtime-boot](node-runtime-boot.md)                   | Node の実行環境をページを開いたときに起動し、npm install は入っている依存がロックファイルと一致すると判定できないときだけ、起動のコマンドは保存したファイルが無いときだけ自動で実行する |
| [unrestricted-shell](unrestricted-shell.md)                 | 訪問者に WebContainers のシェルを制限なしで使わせ、動かせるかをブラウザの名前でなく起動を試して判定する                                                                                 |
| [save-visitor-files](save-visitor-files.md)                 | 訪問者のファイルを埋め込みの ID ごとに IndexedDB に保存し、シークレットのファイル、ビルドの出力、.git、リンクを除き、上限を付ける                                                       |
| [restart-with-current-files](restart-with-current-files.md) | Node の実行環境を起動し直すときは、破棄する前の実行環境から読んだ作業ディレクトリのファイルで起動する                                                                                   |
| [memory-reload-notice](memory-reload-notice.md)             | iOS と iPadOS のときだけ、sessionStorage の印で pagehide を通らない読み込み直しを見分け、知らせを出す                                                                                   |

## 画面の見た目と配置

| ADR                                                 | 決定                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [dense-text-and-targets](dense-text-and-targets.md) | コードを動かす画面だけ、文字を 12px と 13px まで小さくし、押せる領域をマウスでは 24×24 CSS px、触る端末では 44×44 CSS px にする     |
| [narrow-layout](narrow-layout.md)                   | コードを動かす画面を、幅が 48rem 未満か高さが 500px 未満のときに狭い配置にし、高さが 500px 未満ではペインを左の縦のタブで切り替える |
| [flush-panes](flush-panes.md)                       | コードを動かす画面のペインを、間を空けずに 1px の罫で仕切り、面の角を丸めない                                                       |

## SQL

| ADR                                         | 決定                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [sql-result-rows](sql-result-rows.md)       | SQL の結果を 100,000 行まで全て返し、ページ送りで見られるようにする                                                |
| [pglite-load-timing](pglite-load-timing.md) | PGlite を、SQL のパネルだけを出すページでは開いたときに、Node の実行環境と一緒のページでは初めて使うときに読み込む |
