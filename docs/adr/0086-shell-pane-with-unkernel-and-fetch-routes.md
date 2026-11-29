# ADR-0086: シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP をページの fetch と、許したホストだけを取りに行く Worker で通す

## Status

承認

## Context

プレイグラウンドに、訪問者が apk、npm install、curl を使えるシェルのペインを足す方式と、シェルの外への通信の通し方を決める必要がある。
費用を掛けずに運用することを条件にする。

- 訪問者のコードは訪問者のブラウザの中だけで動かし、サイトのサーバーに送らない。Worker はハンドラを持たず、静的アセットの配信だけを行う。
  - ADR-0008: [読者の identity を前提とする機能を作らず、バックエンドを持たない](0008-no-reader-identity.md)
- Node と npm の実行は WebContainers で行い、IDE のファイルは WebContainers の fs に置く。
  - ADR-0033: [Node と npm の実行に WebContainers を採り、実行環境と画面の間をインターフェースで分ける](0033-webcontainers-for-node.md)
- 訪問者が書いたコードを動かすものと、サイトと違うレスポンスヘッダが要るものは、サブドメインに分ける。1 つのアプリは、1 つの Worker と 1 つのホスト名に割り当てる。
  - ADR-0031: [サブドメインに分ける規則を決め、1 つのアプリを 1 つの Worker とホスト名に割り当てる](0031-subdomains-and-workers.md)
- unkernel は、Linux の kernel を WASM にして、ブラウザの Web Worker の中で Alpine を動かす。0.2.0 はプレリリースである。
  - 出典: [unkernel](https://www.npmjs.com/package/unkernel)
- unkernel の distro は、ページが配る erofs のイメージの URL を渡して読む。Range の要求で、要る分だけを読む。
- unkernel の network は、`connect` と `lookup` を持つ backend で差し替えられる。0.2.0 の `fetchRoutes(inner, routes)` は、決めたホスト名への平文の HTTP の `GET` と `HEAD` に、ブラウザの `fetch()` で答える。ほかのホスト名は `inner` に渡し、`inner` が無ければ断る。kernel を Web Worker で動かす形（`worker: true`）は network を spec でしか受けず、spec の route は base URL の文字列である。本文のある要求には 400 を、ほかの method には 405 を返す。ゲストの TLS は扱わない。
  - 出典: unkernel 0.2.0 の `dist/_chunks/index.d.mts` の `fetchRoutes` と、`dist/_chunks/core.mjs` の `parseHead`
- ページの `fetch()` で中身を読めるのは、CORS のヘッダを返すホストだけである。2026-11-29 に、`Origin` を付けた要求で確認した。
  - `registry.npmjs.org`、`proxy.golang.org`、`sum.golang.org`、`pypi.org` は `Access-Control-Allow-Origin: *` を返した。
  - `dl-cdn.alpinelinux.org` と、確認した 6 つの Alpine のミラーは、CORS のヘッダを返さなかった。
- Cloudflare Workers の `connect()`（TCP）は、Cloudflare の IP への接続を断る。npm の registry は Cloudflare の IP にある。Workers の `fetch()` に、この制限は無い。
  - 出典: [Cloudflare Workers: TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)
- Workers の静的アセットは、1 ファイル 25 MiB までである。R2 は、月 10 GB の保存と月 1,000 万回の読み出しまでが無料で、外への転送に費用が掛からない。
  - 出典: [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Fly.io は、新しい組織に無料枠を持たない。常時起動の shared-cpu-1x 256MB は月 $2.19 である。
  - 出典: [Fly.io Resource Pricing](https://fly.io/docs/about/pricing/)
- Oracle Cloud の Always Free の VM は、7 日のあいだ CPU の 95 パーセンタイル、network、メモリ（A1 だけ）の使用率が 20% を下回ると、idle として回収されうる。
  - 出典: [Oracle: Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)

## Decision

### 1. シェルのペイン

シェルのペインは、unkernel の Alpine で動かす。
ペインを開いたときに、unkernel の SDK、kernel、distro のイメージを読み込む。
ペインを開かない訪問者に、unkernel の読み込みの時間と転送量を掛けないためである。

ゲストの VM の持続ディスクは、IndexedDB に保存する。
再訪で、入れた package と書いたファイルをやり直さないためである。
保存の量に上限は設けず、シェルのペインに、持続ディスクを消すボタンを置く。

IDE のファイルとシェルのつなぎは、ADR-0048 の Decision 5 にある。

### 2. 入れ済みの distro のイメージ

distro は、Alpine の latest-stable に `nodejs`、`npm`、`go`、`curl` を入れたイメージにし、サイトが作って配る。
外への通信が平文の HTTP に限られても、よく使うコマンドを最初から使えるようにするためである。

- イメージの中の設定で、apk の repositories、npm の registry、Go の `GOPROXY` を、Decision 3 で通る `http://` の URL にしておく。
- イメージは、R2 の bucket に置き、Decision 3 の Worker が `/images/` のパスで配る。Go を含むイメージは、Workers の静的アセットの 1 ファイルの上限を超えるためである。
- イメージを作るスクリプトと、イメージの中の package の license の一覧は、リポジトリに置く。

### 3. 外への通信

ゲストの外への通信は、unkernel の `fetchRoutes` で、平文の HTTP の `GET` と `HEAD` だけを通す。
kernel は Web Worker で動かし（`worker: true`）、network は spec で渡す。spec の wisp の `servers` は空（`[]`）にし、`routes` に下のホストの base URL を書く。
route に無いホストへの接続は、どこにも送られない。0.2.0 の wisp の backend は、server の無いまま 10 秒待って接続を断り、その前に curl や wget の時間切れが来ればそちらで終わる。外へ何も送らず、偽の URL を持たないためである。
サーバーを持たず、費用を掛けずに、apk と npm install を動かすためである。

- CORS の `*` を返す次のホストは、ブラウザの `fetch()` で直接取りに行く。
  - `registry.npmjs.org`、`proxy.golang.org`、`sum.golang.org`
- CORS のヘッダを返さないホストは、許したホストだけを取りに行く Worker を通す。
  - Worker の名前は `fukuemon-dev-shell`、ホスト名は `shell.fukuemon.dev` にする。
  - 許すホストは `dl-cdn.alpinelinux.org` だけにする。
  - Worker は、`/fetch/<ホスト>/<パス>` の `GET` と `HEAD` を、許したホストに `fetch()` で送り、応答に CORS のヘッダを足して返す。許していないホストと、ほかの method は断る。
- ゲストの `https://` の URL、`POST`、HTTP のほかのプロトコルは通らない。訪問者は、許したホストを `http://` の URL で curl できる。

### 4. ADR-0008 との関係

足す Worker は、ADR-0008 の「バックエンドを持たない」の例外に当たる。ADR-0008 に例外を足した。

- 足す Worker は、読者の identity、読者のデータ、認証を持たない。許したホストの公開の package を中継し、サイトが作ったイメージを配るだけにする。
- サイトの Worker（`fukuemon.dev`、`play.fukuemon.dev`）は、静的アセットの配信だけを続ける。

## Verification

#289 の試作で、unkernel 0.2.0 を、Playwright の Chromium（headless）で動かした（Apple M2、localhost の配信）。
外への通信は、ローカル環境で動かした wisp-js 0.5.3 の server を通した。

| 処理                                                | 初回                                      | 再訪     |
| --------------------------------------------------- | ----------------------------------------- | -------- |
| シェルのペインを開くボタンを押してから使えるまで    | 0.79 秒                                   | 1.05 秒  |
| `apk add curl nodejs npm socat inotify-tools`       | 9.4 秒                                    | 入れ済み |
| `npm install vite@7.2.4`                            | 55.9 秒で入り、`vite` の版は 7.2.4 だった |
| vite の起動（ゲストの中の curl が応答を受けるまで） | 10.8 秒                                   | 11.0 秒  |

- ペインを開く前のページと Web Worker の要求に、unkernel の kernel、SDK、distro は無かった。
- 試作の再訪で、ページ全体の IndexedDB の使用量は 167 MB だった。VM の持続ディスク、`node_modules` の控え、PGlite を含む。

同じ試作のブランチで、外への通信を `fetchRoutes` だけにして、unkernel 0.2.0 の Node の SDK で Alpine 3.24.4 を動かした（Apple M2）。
`dl-cdn.alpinelinux.org` と `registry.npmjs.org` の route は、`https://` の元のホストに `fetch()` で送る関数にした。
関数は、`Accept`、`Range`、`If-None-Match`、`If-Modified-Since` のヘッダを転送した。
ブラウザの CORS は、この試作では通っていない。2 つのホストの CORS のヘッダは、Context のとおり別に確認した。
この回は `inner` の無い `fetchRoutes` に関数の route を渡したので、Decision 3 の spec の形とは、route に無いホストの結果が違う。

| 処理                                                                                                                    | 結果                                      |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| apk の repositories を `http://dl-cdn.alpinelinux.org/alpine/v3.24/main` と `community` にし、`apk add nodejs npm curl` | 8.4 秒で入った                            |
| `npm config set registry http://registry.npmjs.org/` の後に `npm install vite@7.2.4`                                    | 46.3 秒で入り、`vite` の版は 7.2.4 だった |
| `curl http://registry.npmjs.org/is-number`                                                                              | 200                                       |
| `curl https://registry.npmjs.org/is-number`                                                                             | 接続に失敗した（終了コード 7）            |
| `curl http://example.com/`                                                                                              | 名前を解決できなかった（終了コード 6）    |

- npm 11.12.1 は、packument の tarball の `https://registry.npmjs.org/...` を、設定した `http://` の registry に置き換えて取った。route が受けた 111 の要求のうち 13 が tarball で、全て `registry.npmjs.org` の route を通った。`replace-registry-host` はデフォルトの `npmjs` だった。
- npm は、packument を `Accept: application/json` で要求した。

同じ試作のブランチで、ブラウザの中でも流した。
Playwright の Chromium（headless）で、cross-origin isolation の状態のページから、kernel を Web Worker で動かした（`worker: true`）。
network は Decision 3 のとおり spec で渡し、wisp の `servers` を空にした。
`routes` には、`registry.npmjs.org` と `dl-cdn.alpinelinux.org` の base URL を書いた。
`dl-cdn.alpinelinux.org` は、ページと別の origin の手元の中継を通した。中継は Worker の代わりで、CORS のヘッダを足して返す。
`registry.npmjs.org` は、ブラウザから直接取りに行った。

| 処理                                                  | 結果                                      |
| ----------------------------------------------------- | ----------------------------------------- |
| `apk add nodejs npm curl`                             | 9.6 秒で入った                            |
| `npm install vite@7.2.4`                              | 60.4 秒で入り、`vite` の版は 7.2.4 だった |
| `node_modules` を消して、もう一度 `npm install`       | 12.4 秒で入った                           |
| `curl -I http://registry.npmjs.org/is-number`         | 200                                       |
| `wget -T 5 http://example.com/`（route に無いホスト） | 5 秒で時間切れになった                    |
| 続けて `curl -m 20 http://example.com/`               | 5.0 秒で接続に失敗した（終了コード 7）    |

- preflight の `OPTIONS` は 0 件だった。ブラウザが送った 112 の要求に、`If-` で始まるヘッダは無かった。
- `registry.npmjs.org` の packument の応答は gzip で、`Content-Length` を持たなかった。tarball の応答は圧縮が無く、`Content-Length` を持った。npm install は、どちらも受け取って通った。
- spec の route は文字列なので、`Accept` はゲストから渡らない。npm install は、それでも通った。
- 次のことは確認していない。
  - Cloudflare の上の Worker で、許したホストを中継すること。Workers の無料の plan の CPU の時間の上限に当たらないこと
  - Go が、`http://` の `GOPROXY` と `sum.golang.org` で、モジュールを取れること
  - 入れ済みのイメージの大きさと、初回の読み込みの時間
  - Chromium のほかのブラウザ
  - npm のキャッシュが古くなった後の npm install と、2 回目の `apk update` で、条件付きのヘッダと preflight が起きないこと。起きるなら、Worker が preflight の `OPTIONS` に答えるか
  - Cloudflare の Worker が上流の圧縮した応答を返すときに、`Content-Length` と本文の長さが合うこと。試作の中継は、展開した本文の長さを入れ直した

## Considered Options

シェルのペインの方式の選択肢は次のとおり。

| 選択肢                       | 強み                                                                                         | 弱み                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **採用:** unkernel の Alpine | 試作で、apk、curl、vite が動いた。ペインを開いたときだけ読み込め、開いてから 0.79 秒で使えた | 0.2.0 はプレリリースである。npm の `license` は `MIT AND GPL-2.0-only` である                             |
| v86                          | BSD-2-Clause である                                                                          | guest は 32 bit の x86 である。外への通信にプロキシが要る。起動の時間は確認していない                     |
| container2wasm               | container のイメージをそのまま動かせる                                                       | CPU をエミュレーションする。`delegate` の通信には、ホストの c2w-net が要る。イメージの中に GPL などを含む |
| CheerpX（WebVM）             | disk を必要な分だけ読む                                                                      | 自前で置くには商用ライセンスが要る。外への通信に Tailscale の exit node が要る                            |

外への通信の選択肢は次のとおり。

| 選択肢                                                                                                                                                                                                                         | 強み                                                                                                         | 弱み                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| **採用:** `fetchRoutes` と、許したホストだけを取りに行く Worker                                                                                                                                                                | 費用が掛からず、無料の plan の上限を超えても課金されない。サーバーと OS を持たない。公開のプロキシにならない | `https://` の URL、`POST`、TCP の通信が通らない。手元と違う設定（`http://` の registry）が要る                        |
| Fly.io の `nrt`（東京）の常時起動の Machine で wisp-js を動かし、`wisp.fukuemon.dev` で受ける。private と loopback の IP を拒み、ポートを 80 と 443 に絞り、IP ごとの同時の接続を 4 本、1 つの接続の stream を 32 本までにする | 試作と同じ server を置ける。`https://` も `git clone` も通る                                                 | 月 $2.19 と転送量の費用が掛かる。サイトが運用する初めてのサーバーになる。ブラウザの外からも使える公開のプロキシになる |
| Oracle Cloud の Always Free の VM で wisp-js を動かす                                                                                                                                                                          | 外への転送が月 10 TB まで無料。`https://` も通る                                                             | 使う人が少ないあいだ、idle として回収されうる。OS の更新を自分でする。AUP のプロキシの扱いを確認できなかった          |
| Google Cloud の e2-micro の無料枠で wisp-js を動かす                                                                                                                                                                           | VM が無料                                                                                                    | 外への転送の無料枠が北米から月 1 GB で、超えると課金される。リージョンが米国だけで、遅延が増える                      |
| Cloudflare Workers に Wisp の server を移植する                                                                                                                                                                                | サイトと同じ基盤に置ける                                                                                     | `connect()` が Cloudflare の IP に届かず、npm の registry に届かない。Workers 向けの Wisp の server が無い            |
| 外への通信を持たず、入れ済みのイメージだけにする                                                                                                                                                                               | 通信が無い                                                                                                   | 新しい package を入れられない                                                                                         |
| npm の取得を WebContainers に寄せ、ゲストに写す                                                                                                                                                                                | 追加の費用が無い                                                                                             | apk が使えない。native の binary が、ゲストの Linux で動くかが分からない                                              |
| unkernel のデフォルトの `wss://wisp.pi0.io` を使う                                                                                                                                                                             | 運用が要らない                                                                                               | 知っている origin の接続だけを受け、使えなかった                                                                      |

## Consequences

### Positive

- 訪問者は、シェルで apk、npm install、Node、Go を使える。
- サイトは、サーバーと費用を持たない。
- シェルのペインを開かない訪問者の読み込みは、増えない。

### Negative

- 訪問者のシェルから、`https://` の URL、`POST`、TCP の通信は通らない。
- curl は、Decision 3 の 4 つのホストに、`http://` の URL でだけ届く。
- 許したホストの一覧と、イメージを作るスクリプトを保つ。Alpine、Node、Go の更新のたびに、イメージを作り直す。
- 訪問者ごとに、IndexedDB の使用量が VM の持続ディスクの分だけ増える。試作の再訪で、ページ全体の IndexedDB の使用量は 167 MB だった。
- unkernel 0.2.0 はプレリリースである。`fetchRoutes` の振る舞いが版で変わりうる。
