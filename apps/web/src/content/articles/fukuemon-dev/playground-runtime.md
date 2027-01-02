---
contentId: fukuemon-dev-playground
title: fukuemon.dev のプレイグラウンドの仕組み
description: ブラウザの中で Linux VM と PGlite を動かす、fukuemon.dev のプレイグラウンドの仕組みをまとめた記事である。
tags: [プレイグラウンド, Linux VM, PGlite]
status: published
publishedAt: 2027-01-02
order: 2
---

`fukuemon.dev` の記事に埋め込んだプレイグラウンドでは、バックエンドサーバーを一切使わずに、ブラウザの中だけでサンプルコードの実行環境やデータベースが動きます。
現在は WebAssembly 上の Linux VM で動かす Node.js と、ブラウザ内 PostgreSQL の `PGlite` に対応しています。
一度「実行」したあとは手動で「保存」するとサーバーが再起動し、同じデータベースに対して隣のタブから SQL や実行計画を試すこともできます。

この記事では、シリーズの第 2 回として、記事の埋め込み枠と `/playground` の裏側にある実行環境の仕組みを紹介します。
ブラウザの中でコードの実行環境やデータベースを動かす仕組みに興味がある方や、WebAssembly と Service Worker を使ったサンドボックス設計に関心がある方に向けた記事です。

## 実行環境を読み込むタイミングと、起動の流れ

次の埋め込み枠は、標準の `pg` パッケージで PostgreSQL につながり、テーブルの行を HTML で返す Node.js サーバーの教材です。
サイト上ではここに初期ファイルの `server.js` と「エディタで開く」ボタンが表示され、枠を開いて「実行」を押すと、ブラウザの中で Linux VM と PostgreSQL が動いて 3000 番ポートの画面がプレビューに出ます。
実行環境を起動できないブラウザでは、理由とあわせて「ブラウザと OS を最新版にするか、PC の Chrome か Edge で開いてください。」と案内します。

```playground
node-pg
```

記事に実行環境を埋め込むうえで守っている条件は、**記事を読むだけの訪問者にはカーネルやディスクイメージの通信を一切発生させないこと** です。
そのため、起動は二段階で遅らせています。

1. **記事を開いた時点では `iframe` すら作らない**: 「エディタで開く」または画面端の「コード」ボタンを押したときに、初めて `play.fukuemon.dev` の `iframe` を生成する
2. **枠を開いた直後は初期ファイルだけを見せる**: 最初は軽量な初期ファイル JSON だけを読んでエディタを描画し、訪問者が「コードを編集する」「実行を押す」「端末に入力する」のいずれかを行ったときに Linux VM の起動を始める

Linux VM の起動にはイメージの取得とマウントが伴うため、起動が終わるまでエディタを入力禁止にすると、すぐ試したい訪問者の手を止めてしまいます。

そこで埋め込み枠では、VM が立ち上がる前からメモリ上に編集内容の下書きを保持し、エディタを押すか文字を入力した時点で裏側の VM 起動を始めます。
起動中に続けて編集された差分もそのままメモリに積み上げておき、VM のマウントが完了した時点でまとめてゲストのファイルシステムへ書き込みます。
コードの編集や端末への入力で起動した場合はファイルシステムの準備までで止め、「実行」を押したときに初めてサーバーの起動コマンドを動かします。

また、広い画面では右側のペイン、スマートフォンでは下から引き上げるシートとして同じ 1 つの `iframe` を使い回します。
記事ページと埋め込み枠のやり取りはスキーマで検証した `postMessage` に限定し、必ず送信元のオリジンと `iframe` のウィンドウ参照の両方を確認してから処理しています。

## プレイグラウンドの全体構成

埋め込み枠の中でコードを実行したとき、訪問者のコードを動かすサーバーは裏側に存在しません。
第 1 回で紹介したサーバー側のオリジンは静的ファイルとディスクイメージを配るだけで、実際のプロセスとデータベースはすべてブラウザの中で動きます。

下の構成図のとおり、Linux VM、`PGlite`、プレビューの中継処理は `play.fukuemon.dev` 内で連携し、Web サーバーの画面だけが別オリジン `preview.fukuemon.dev` に切り離されます。

![コード実行時に訪問者のブラウザの中で Linux VM、PGlite、プレビュー中継、別オリジンのプレビュー iframe がつながる構成図](./playground-runtime.png)

※ 画面の「ターミナル」タブは別のシェル専用環境ではなく、Node.js を動かしている Linux VM 内の `/bin/sh` につながっています。

ブラウザの実行環境には、WebAssembly 上で動く OSS の小さな Linux カーネルの [unkernel](https://github.com/pithings/unkernel) と、WebAssembly 版 PostgreSQL の [PGlite](https://pglite.dev/docs/about) を組み合わせました。
外部の商用利用規約やサードパーティの CDN に依存せず、必要なイメージをすべて自前の Cloudflare Workers と R2 から配信できるため、この組み合わせを採用しています。
ブラウザ内の OS を自前で作る案も検討しましたが、構築と保守の負担が大きいため今回は採用せず、将来の選択肢として残しています。

図のとおり、ブラウザの中は `play.fukuemon.dev` と `preview.fukuemon.dev` の 2 つのオリジンに分かれています。
`play.fukuemon.dev` の中では、エディタや端末の画面、プレビューの中継処理、Web Worker で動く Linux VM、そして別の Web Worker で動く `PGlite` が連携します。
一方、Linux VM の中で立ち上がった Web サーバーの画面だけは、右側の `preview.fukuemon.dev` の `iframe` に隔離して描画します。

## ディスクイメージの構成と配信方法

Linux VM は [WebAssembly JavaScript Promise Integration (JSPI)](https://github.com/WebAssembly/js-promise-integration) を使ってブラウザの Web Worker 上で動いています。
教材を起動するたびに依存パッケージをレジストリから取得して展開すると、初回描画までの待ち時間が大きく伸びます。

そこで、あらかじめビルドした「共通の OS イメージ」と「教材ごとの依存パッケージのイメージ」の 2 枚の読み取り専用イメージ（[EROFS - Enhanced Read-Only File System](https://docs.kernel.org/filesystems/erofs.html)）を R2 に置く構成にしました。
Linux VM 上の仕組み自体は特定の言語に縛られませんが、現在実装しているのは Node.js の教材だけです。
依存パッケージ側のイメージには、教材別の `node_modules`（Vite の事前バンドルキャッシュを含む）を入れています。
実行時は 4 MiB 単位の HTTP Range リクエストを使い、アクセスされたブロックだけをオンデマンドに読み込みます。

下の図のとおり、R2 から届く 2 枚の読み取り専用イメージに対し、パッケージの書き込み差分は OPFS、編集する `/work` のコードは IndexedDB へ分けて重ねています。

```mermaid
flowchart LR
    subgraph r2["R2 からの Range 配信"]
        os["共通 OS イメージ"]
        nm["教材別パッケージイメージ (node_modules)"]
    end

    subgraph guest["Linux VM 内"]
        root["/ (ランタイム・基本コマンド)"]
        overlay["/work/node_modules (OverlayFS)"]
        work["/work (tmpfs: 編集するコード)"]
    end

    subgraph storage["ブラウザの保存領域"]
        opfs["OPFS (パッケージの書き込み差分)"]
        idb["IndexedDB (編集ファイルの保存先)"]
    end

    os -->|"必要なブロックだけ取得"| root
    nm -->|"読み取り層 (lowerdir)"| overlay
    opfs -->|"書き込み層 (upperdir)"| overlay
    work <-->|"変更を同期"| idb
```

OS と依存パッケージを 1 枚にまとめず 2 枚のディスクに分けているのは、キャッシュ効率と Linux のファイルシステム制約の両方を満たすためです。

1 つはキャッシュと容量の効率です。
1 枚にまとめると、教材を増やすたびにランタイム本体を含む OS 丸ごとの容量が重複します。
2 枚に分けておけば、別の教材を開いたときにも共通 OS のブラウザキャッシュをそのまま再利用できます。

もう 1 つは Linux の [Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html) の制約です。
OS と `node_modules` を 1 枚のイメージにまとめてルートに overlay を掛けると、ディレクトリ操作の `rename(2)` が別デバイス扱い（`EXDEV`）になって失敗します。
`node_modules` を別のディスクに分けることで、OPFS の書き込み層を重ねる overlay に `redirect_dir=on` を付けられ、配下のディレクトリを `rename(2)` できるようにしています。

教材のロックファイルが、入っている依存の記録と一致していれば、起動時の `npm install` は省きます。
実行時にゲストから届く外部の接続先は npm のレジストリ（`registry.npmjs.org`）だけで、中継サーバーを置かずに訪問者のブラウザが直接つなぎます。
`package.json` の編集やターミナルの `npm install` でレジストリにあるパッケージを追加できますが、git や URL を指定した依存は取得できません。

訪問者が編集する `/work` はメモリ上の `tmpfs` に置き、保存対象のファイルだけを IndexedDB に記録して起動のたびに書き戻しています。
`.env` などのシークレットやビルド出力、上限を超えたファイルといった保存対象外のファイルを、OPFS の永続ディスクに残さないためです。
OPFS ディスクには `node_modules` などの書き込み差分だけを置くため、イメージの更新時にディスクを破棄しても IndexedDB 側のファイルは失われません。
なお、ブラウザがサイトデータを消去することがあるため、保存期間までは保証していません。

## Node.js から PostgreSQL（PGlite）への接続方法

データベースを使う教材では、Node.js のコードから書き込んだ結果をその場で「SQL」タブから検索したり、「ER 図」タブでテーブル定義として確認したりできるようにしています。

もし SQL タブ用と Node.js 用で別々のデータベースを持つと状態が分断され、逆に Linux VM の中にも `PGlite` を入れると転送量が増えて SQL だけの教材でも Linux VM の起動が必要になってしまいます。
そこで、**PostgreSQL は Linux VM の外（ページの Web Worker 上で動く `PGlite`）に 1 つだけ置く** 構成にしました。

SQL だけの教材では Linux VM を一切起動せず、`PGlite` だけでクエリ実行、`EXPLAIN`、ライブのスキーマから描く ER 図がすぐ動きます。
一方、冒頭の教材のように Node.js から接続する教材では、ゲスト Linux 内に Unix ドメインソケット（`/tmp/.s.PGSQL.5432`）を待ち受ける小さな中継プロセスを起動します。

ゲストにはあらかじめ `PGHOST=/tmp` などの環境変数を渡してあるため、教材のコードは引数なしの `new pg.Pool()` を呼ぶだけです。
中継プロセスが受け取った PostgreSQL の [ワイヤプロトコル](https://www.postgresql.org/docs/current/protocol-flow.html) のバイト列は、標準入出力を通じてホスト側へ渡され、そのまま `PGlite` の生プロトコル実行 API へ届きます。

1 つの `PGlite` に対して Node.js の複数コネクションと画面の「SQL」タブから同時に要求が来ても競合しないよう、Web Worker 側ではすべての要求を 1 本のキューに並べています。
ワイヤプロトコル応答の末尾にあるトランザクション状態を見て、ある接続が `BEGIN` でトランザクションを開いている間は他の接続や「SQL」タブのクエリを割り込ませずに待たせる仕組みです。
なお、「SQL」タブからの実行は 30 秒まで待ち、開いているトランザクションがそれまでに終わらなければ打ち切って実行しなかった旨を返します。

## プレビュー画面の表示と、安全のための隔離

ゲスト Linux の中で `localhost:3000` のサーバーが立ち上がったあと、その画面を安全に表示するのが `preview.fukuemon.dev` の `iframe` です。
第 1 回で触れたとおり、訪問者が動かしたサーバーの HTML やスクリプトから `play.fukuemon.dev` の IndexedDB を守るため、プレビューは必ず兄弟サブドメインで開きます。

`preview.fukuemon.dev` の Worker 自体は訪問者のリクエストをバックエンドへ中継せず、[サービスワーカー API](https://developer.mozilla.org/ja/docs/Web/API/Service_Worker_API) を含む中継用のページとスクリプトを返します。
あわせて、Service Worker のスコープ外へ出た遷移を元のパスへ戻します。
`/__uk/` 配下への通常のプレビューリクエストはブラウザの中で完結し、下の図の順で Service Worker・中継ページと `play.fukuemon.dev` を経て Linux VM 内のサーバーを往復します。

```mermaid
sequenceDiagram
    participant Frame as プレビュー画面 (preview.fukuemon.dev)
    participant SW as Service Worker・中継ページ
    participant Play as プレイグラウンド (play.fukuemon.dev)
    participant VM as Linux VM 内サーバー (unkernel)

    Frame->>SW: /__uk/ 配下の HTTP リクエスト
    SW->>Play: postMessage でリクエストを中継
    Play->>Play: メモリ上の Cookie jar から Cookie を付与
    Play->>VM: 仮想ソケットへ HTTP/1.1 リクエスト送信
    VM->>Play: 標準出力へ HTTP・console の記録行を出力
    VM-->>Play: HTTP レスポンス (Set-Cookie を含む)
    Play->>Play: Set-Cookie を Cookie jar に保管
    Play-->>SW: レスポンスのヘッダと本文を返却
    SW-->>Frame: HTML を描画 (WebSocket 中継スクリプトを注入)
```

ブラウザの中だけで Web サーバーの振る舞いを再現するために、ページ側とゲスト側で 3 つの処理を補っています。

1 つ目は **Cookie の補完** です。
ブラウザの Fetch API で扱う `Request` や `Response` では、`Cookie` と `Set-Cookie` が禁止ヘッダになっており、そのまま通すとブラウザに落とされます。
リダイレクトやセッションを扱うコードでも Cookie が動くよう、`play.fukuemon.dev` 側のメモリ上に [RFC 6265](https://www.rfc-editor.org/rfc/rfc6265) に沿った、実行環境内のポート間で共有する Cookie jar を持たせました。
仮想ソケットへリクエストを流す直前に `Cookie` を付与し、生のレスポンスから `Set-Cookie` を回収しています。
なお、この Cookie jar はプレイグラウンド内の通信を動かすための最小限の仕組みなので、`SameSite` 属性の判定やブラウザ本体の `document.cookie` との連動は持っていません。

2 つ目は **HMR（Hot Module Replacement）用の WebSocket 中継** です。
フロントエンドのサンプルでコードを書き換えたときにすぐプレビューを更新できるよう、Service Worker は HTML レスポンスへ小さな中継スクリプトを差し込みます。
プレビュー内の `WebSocket` 通信も、`postMessage` と仮想ソケットの双方向ストリームへ中継しています。

3 つ目は **HTTP 通信と `console` の構造化ログ** です。
複数のサーバーが裏側で通信したとき、端末の文字列だけではヘッダや順序を追いにくくなります。
現在の記録は Node.js 専用の仕組みとして実装しており、Node.js の起動時に `NODE_OPTIONS` で記録用のスクリプトをプリロードして `http.Server` と `console` をラップしています。
送受信の内容や出力を専用の接頭辞が付いた 1 行 JSON として標準出力へ書き出させ、ページ側でその行だけを抜き出して「ネットワーク」タブと「コンソール」タブに分けて表示しています。

## 対応ブラウザの判定方法

`unkernel` のマルチコアカーネルを動かすには、JSPI（[WebAssembly.Suspending](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Suspending)）と [オリジン間の隔離（`window.crossOriginIsolated`）](https://developer.mozilla.org/ja/docs/Web/API/Window/crossOriginIsolated) が必要です。
それに加えて、Web Worker 内から CPU ごとの Worker を立ち上げるネストした Web Worker、`Atomics.waitAsync`、まとまった共有メモリの確保も求められます。

JSPI 自体は [Chrome Platform Status](https://chromestatus.com/feature/5674874568704000) のとおり、デスクトップ版・Android 版の Chrome 137 と Edge 137 で有効になりました。
その後 [Firefox 153](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/153) と [Safari 27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes)（iOS 版を含む）にも入り、[Web Platform Status](https://webstatus.dev/features/wasm-jspi) 上でも仕様の実装自体は広がっています。

ただし、JSPI 以外にも共有メモリやネストした Web Worker などの条件が重なるため、実際の利用可否は User-Agent の文字列では決め打ちしていません。
オリジン間隔離の状態や、小さな WebAssembly モジュールで JSPI の中断・再開を試す機能検査、そして実際の VM 起動の成否で判定しています。
起動できない環境でもページ全体をエラーで塞ぐことはせず、理由とあわせてブラウザと OS を最新版にするか、PC の Chrome か Edge で開く案内を表示します。
記事の埋め込み枠でのコード編集・保存や、`PGlite` だけで動く SQL 専用の教材はそのまま使える設計です。

## 配信するイメージのライセンスとソースコード

Linux カーネル（GPL-2.0-only）や Alpine 由来のパッケージを含むイメージは、外部サービスではなく自前の `runtime-images.fukuemon.dev` から配信しています。
そのためイメージの作成時に、OS・`node_modules`・カーネルごとのライセンス表記と CycloneDX 形式の部品表（SBOM）を生成して同じ配信先に置いています。
コピーレフト（GPL・LGPL など）の部品については、対応するソースコードのアーカイブも同じホストから配信し、控えが欠けていればビルドを失敗させます。
各イメージのライセンス表示やソースの入手先は、プレイグラウンド内のライセンス画面から一覧できます。

## まとめ

この記事では、`fukuemon.dev` のプレイグラウンドの裏側にあるブラウザ内実行環境の構成を紹介しました。
Linux VM（`unkernel`）と 2 枚の EROFS イメージ配信、Web Worker 上の `PGlite` へのソケット中継、そして別オリジンの Service Worker 中継を組み合わせています。

訪問者のコードをサーバーで動かさない方針を貫いたことで、待機コストやコンテナ隔離の運用を抱えずに、静的配信と R2 のイメージ配信だけで記事内のサーバー実行とデータベース連携をまかなえています。
公開リポジトリの設計文書には、Linux VM とは別の WebAssembly 実行環境で動かす Go 対応や、シェル専用ペインの構想も載せており、今後ブラウザ側の制約を確認しながら検討していく余地を残しています。

PC の Chrome や Edge など、実行環境が起動するブラウザでは次の操作を試せます。

- 冒頭の埋め込み枠で `server.js` の HTML や SQL を書き換えて再実行し、「SQL」タブや「ER 図」タブ、「ネットワーク」タブの表示を見比べる
- 埋め込み枠の「ターミナル」タブでコマンドを打ち、`/work` のファイルや Unix ドメインソケットの様子を確認する
- ナビゲーションの「プレイグラウンド」から、React（Vite）、React と Hono、Hono、Node の HTTP サーバー、PostgreSQL の 5 種類のサンプルを切り替えて動かす

## 参考

- [Fukuemon/fukuemon.dev](https://github.com/Fukuemon/fukuemon.dev) — GitHub
- [unkernel](https://github.com/pithings/unkernel) — pithings（GitHub）
- [PGlite](https://pglite.dev/docs/about) — ElectricSQL
- [WebAssembly JavaScript Promise Integration (JSPI)](https://github.com/WebAssembly/js-promise-integration) — WebAssembly Community Group（GitHub）
- [WebAssembly.Suspending](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Suspending) — MDN Web Docs
- [JavaScript promise integration (WebAssembly)](https://webstatus.dev/features/wasm-jspi) — Web Platform Status
- [JavaScript Promise Integration](https://chromestatus.com/feature/5674874568704000) — Chrome Platform Status
- [Firefox 153 release notes for developers](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/153) — MDN Web Docs
- [Safari 27 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes) — Apple Developer Documentation
- [Window: crossOriginIsolated プロパティ](https://developer.mozilla.org/ja/docs/Web/API/Window/crossOriginIsolated) — MDN Web Docs
- [サービスワーカー API](https://developer.mozilla.org/ja/docs/Web/API/Service_Worker_API) — MDN Web Docs
- [EROFS - Enhanced Read-Only File System](https://docs.kernel.org/filesystems/erofs.html) — The Linux Kernel documentation
- [Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html) — The Linux Kernel documentation
- [RFC 6265: HTTP State Management Mechanism](https://www.rfc-editor.org/rfc/rfc6265) — IETF / RFC Editor
- [PostgreSQL Documentation: Message Flow](https://www.postgresql.org/docs/current/protocol-flow.html) — PostgreSQL Global Development Group
