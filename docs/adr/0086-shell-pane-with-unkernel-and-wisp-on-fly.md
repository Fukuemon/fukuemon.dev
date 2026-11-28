# ADR-0086: シェルのペインを unkernel の Alpine で足し、外へのネットワークを Fly.io に置く Wisp のプロキシで通す

## Status

提案

## Context

プレイグラウンドに、訪問者が apk、curl、vite を使えるシェルのペインを足す方式と、シェルの外へのネットワークの通し方を決める必要がある。

- 訪問者のコードは訪問者のブラウザの中だけで動かし、サイトのサーバーに送らない。サイトの Worker はハンドラを持たず、静的アセットの配信だけを行う。
  - ADR-0008: [読者の identity を前提とする機能を作らず、バックエンドを持たない](0008-no-reader-identity.md)
- Node と npm の実行は WebContainers で行い、IDE のファイルは WebContainers の fs に置く。
  - ADR-0033: [Node と npm の実行に WebContainers を採り、実行環境と画面の間をインターフェースで分ける](0033-webcontainers-for-node.md)
- unkernel は、Linux の kernel を WASM にして、ブラウザの Web Worker の中で Alpine を動かす。外への TCP は、Wisp のプロトコルで WebSocket のサーバーに渡す。0.2.0 はプレリリースである。
  - 出典: [unkernel](https://www.npmjs.com/package/unkernel)
- unkernel の Wisp の backend は、名前を偽の IP に置き換え、名前のまま Wisp のサーバーに渡す。名前解決はサーバーがする。nslookup と UDP は本物にならない。
- ブラウザの WebSocket は、ヘッダを足せない。Origin のヘッダを確認しても、ブラウザの外からの接続は止められない。
- wisp-js の server（0.5.3）は、`port_whitelist`、`allow_private_ips`、`allow_loopback_ips`、`stream_limit_total` を持つ。`allow_private_ips` と `allow_loopback_ips` のデフォルトは false である。レートの制限は持たない。
  - 出典: [MercuryWorkshop/wisp-js](https://github.com/MercuryWorkshop/wisp-js)
- Cloudflare Workers の TCP sockets は、Cloudflare の IP への接続を断る。npm の registry（`registry.npmjs.org`）は、Cloudflare の IP にある。
  - 出典: [Cloudflare Workers: TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)
  - 出典: [Cloudflare IP ranges](https://www.cloudflare.com/ips/)
- Fly.io の Fly Proxy は、何も流れない WebSocket を閉じない。Machine の auto stop は、止まるときに開いている WebSocket を閉じる。
  - 出典: [Fly.io: WebSockets](https://fly.io/docs/networking/websockets/)

## Decision

### 1. シェルのペイン

シェルのペインは、unkernel の Alpine で動かす。  
ペインを開いたときに、unkernel の SDK と kernel を読み込む。  
ペインを開かない訪問者に、unkernel の読み込みの時間と転送量を掛けないためである。

### 2. IDE とシェルのつなぎ

IDE のファイルは WebContainers の fs を正とし、ゲストの `/mnt/ide` に、unkernel の `MemoryFs` を 9p で mount して写す。

- 両方の向きに、内容が変わったファイルだけを書く。
- `node_modules` とドットで始まるパスは写さない。ゲストの中の Node のツールは、ゲストで入れる。

ネットワークのつなぎは、HTTP の中継だけにする。

- ゲストから WebContainers へ: ゲストが受けた TCP を vsock でページに渡し、WebContainers の中の中継のスクリプトが WebContainers のポートにつなぐ。
- WebContainers からゲストへ: WebContainers の中の HTTP の受け口が受けたリクエストを、ページが `vm.fetch` でゲストに送る。
- vite の HMR の WebSocket は、対象にしない。HTTP だけを中継するためである。
- ゲストで IDE のファイルを watch することは、対象にしない。ゲストの inotify は、ホスト側の変更で発火しないためである。

### 3. 外へのネットワーク

ゲストの外へのネットワークは、Fly.io の Machine で動かす wisp-js の server を通す。  
npm の registry と Alpine の CDN に届き、ローカル環境で動いた wisp-js の server をそのまま置けるためである。

- token は使わない。次の 3 つで守る。
  - private と loopback の IP への接続を拒む。wisp-js の `allow_private_ips` と `allow_loopback_ips` を false にする。
  - 接続先のポートを 80 と 443 に絞る。wisp-js の `port_whitelist` に書く。
  - IP ごとの接続の数を制限する。wisp-js は持たないので、WebSocket の Upgrade を受ける前に数える。
- 接続先のホスト名は絞らない。訪問者が、任意の URL を curl できるようにするためである。
- Machine は、auto stop で止めない。シェルを使っている途中で、WebSocket が閉じないようにするためである。

### 4. ADR-0008 との関係

ADR-0008 は変えない。

- Wisp のプロキシは、サイトの Worker の外の Fly.io に置く。サイトの Worker は、静的アセットの配信だけを続ける。
- Wisp のプロキシは、読者の identity、読者のデータ、認証を持たない。受けた TCP を中継するだけにする。

## 承認の条件

次の値を、オーナーが決める。

1. IP ごとの同時の接続の数と、上限を超えた接続の扱い
2. 1 つの接続の stream の数の上限（wisp-js の `stream_limit_total`）
3. Fly.io の地域
4. Wisp のプロキシのホスト名

## Verification

#289 の試作で、unkernel 0.2.0 を、Playwright の Chromium（headless）で動かした（Apple M2、localhost の配信）。  
外へのネットワークは、ローカル環境で動かした wisp-js 0.5.3 の server を通した。

| 処理                                                | 初回    | 再訪     |
| --------------------------------------------------- | ------- | -------- |
| シェルのペインを開くボタンを押してから使えるまで    | 0.79 秒 | 1.05 秒  |
| `apk add curl nodejs npm socat inotify-tools`       | 9.4 秒  | 入れ済み |
| `npm install vite@7.2.4`                            | 44.0 秒 | 12.8 秒  |
| vite の起動（ゲストの中の curl が応答を受けるまで） | 10.8 秒 | 11.0 秒  |

- ペインを開く前のページと Web Worker の要求に、unkernel の kernel、SDK、distro は無かった。
- `curl https://example.com/` と `curl https://registry.npmjs.org/vite` が 200 を返した。
- WebContainers の fs からゲストへの同期は 706〜716 ミリ秒、ゲストから WebContainers の fs へは 8〜15 ミリ秒だった（各 5 回）。
- ゲストの `inotifywait` は、ホスト側の変更で発火しなかった。
- ゲストの curl で、WebContainers の vite と Go の API の応答を受けた。WebContainers の中の `http.get` とブラウザのペインで、ゲストの vite の応答を受けた。
- 試作の再訪で、ページ全体の IndexedDB の使用量は 167 MB だった。VM の持続ディスク、`node_modules` の控え、PGlite を含む。
- Fly.io の上で wisp-js の server を動かすことは、確認していない。

## Considered Options

シェルとネットワークをつなぐ範囲の選択肢は次のとおり。

| 選択肢                                     | 強み                     | 弱み                                                                  |
| ------------------------------------------ | ------------------------ | --------------------------------------------------------------------- |
| **採用:** HTTP の中継だけにする            | 試作で両方の向きが通った | vite の HMR の WebSocket が通らない                                   |
| 生の TCP を中継し、WebSocket も通す        | HMR が通る               | 試作で WebContainers の中の `http.get` が失敗し、原因が分かっていない |
| WebContainers からゲストへの向きを作らない | 作るものが少ない         | WebContainers の中のコードから、ゲストのサーバーを呼べない            |

Wisp のプロキシの置き場の選択肢は次のとおり。

| 選択肢                                                    | 強み                                                             | 弱み                                                                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **採用:** Fly.io の Machine で wisp-js の server を動かす | 接続先の制限が無い。ローカル環境で動いた server をそのまま置ける | サイトの Worker とは別に、Machine の運用（費用、停止の監視）が要る                                                      |
| Cloudflare Workers に Wisp の server を移植する           | サイトと同じ基盤に置ける                                         | Cloudflare の IP に接続できず、npm の registry に届かない見込みである。Workers 向けの Wisp の server が無く、移植が要る |
| 自前の VPS で wisp-js の server を動かす                  | 接続先の制限が無い                                               | OS の更新を自分でする                                                                                                   |
| unkernel のデフォルトの `wss://wisp.pi0.io` を使う        | 運用が要らない                                                   | 知っている origin の接続だけを受け、使えなかった                                                                        |

悪用を防ぐ形の選択肢は次のとおり。

| 選択肢                                                                   | 強み                                                    | 弱み                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **採用:** token を使わず、IP の種類、ポート、IP ごとの接続の数で制限する | token を作るバックエンドが要らない。ADR-0008 を変えない | ブラウザの外からも、制限の範囲で接続できる                                        |
| ページが短い期限の token を作り、Wisp の URL に付ける                    | 接続できる相手を絞れる                                  | token を作る場所が要り、ADR-0008 の「バックエンドを持たない」を決め直すことになる |

## Consequences

### Positive

- 訪問者は、シェルで apk、curl、vite を使える。
- IDE のファイルをシェルで直すと、WebContainers と Go のビルドし直しまでつながる。
- シェルのペインを開かない訪問者の読み込みは、増えない。

### Negative

- Fly.io の Machine の費用と、停止の監視が要る。
- Wisp のプロキシは、サイトが運用する初めてのサーバーである。訪問者のシェルの外への通信の接続先と、暗号化されていない中身が、プロキシを通る。
- Wisp のプロキシは、ブラウザの外からも、制限の範囲で使える。
- vite の HMR と、ゲストで IDE のファイルを watch する用途は使えない。
- 訪問者ごとに、IndexedDB に VM の持続ディスクを保存する。
- unkernel 0.2.0 はプレリリースである。
