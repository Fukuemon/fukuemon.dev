# シェルのペインを、入れ済みの Alpine のイメージで unkernel で動かし、外への HTTP を許したホストだけを取りに行く Worker で通す

## 決定

- シェルのペインは、サイトが作って配信する Alpine（`nodejs`、`npm`、`go`、`curl` 入り）のイメージを unkernel で動かし、ペインを開いたときだけ読み込む。
- イメージ（Node 入りで約 49 MB）は、Cloudflare Workers Static Assets ではなく Cloudflare R2 の Range 配信で配信する。
- JSPI 非対応ブラウザ（約 20%）では、`checkSupport()` で案内を表示する。
- Node のペインの unkernel 化と、R2 バケット、配信 Worker、イメージの URL 規則、`unkernel-smp.wasm`、ライセンス表示、プロキシを共有する。
- イメージファイルは、シェルと Node で分け、OS イメージを共有しない。
- ゲストから外部への通信は、unkernel の `fetchRoutes` で平文 HTTP の `GET` と `HEAD` だけをページの `fetch()` に渡す。
- CORS ヘッダを返さないホストへは、許可したホストからだけ取得する `runtime-images.fukuemon.dev` の Worker を通す。
- 文字列ルートは `Accept` を落として完全版の packument を取得するため、Worker で `Accept: application/vnd.npm.install-v1+json` を補い、キャッシュする。
  - lock の無いシェルのペインで、Edge キャッシュの有無による差は未確認であり、実測で確認する。

## 理由（Why）

- サーバーを持たず、費用を掛けずに、`apk` と `npm install` を動かすため。
- ペインを開かない訪問者に、unkernel の読み込み時間と転送量を掛けないため。
- Workers Static Assets は単一ファイルが 25 MiB までであり、Range リクエストに 200 を返すことから、大きなイメージを部分取得できないため。
- 外部への通信を平文 HTTP に限っても、よく使うコマンドをイメージに入れて最初から使えるようにするため。
- シェルのイメージは Go と curl を含み、Node の OS イメージと中身が異なるため、イメージファイルを分ける。

## 捨てた案とトレードオフ

- **不採用案**: v86 は、ゲストが 32 bit の x86 であり、外部への通信にプロキシが必要なため採用しない。
- **不採用案**: CheerpX（WebVM）は、自前で置くには商用ライセンスが必要なため採用しない。
- **不採用案**: 常時起動の VM で Wisp の server を動かす案は、費用か運用が掛かり、ブラウザの外からも使える公開プロキシになるため採用しない。
- **不採用案**: Cloudflare Workers に Wisp の server を移植する案は、`connect()` が Cloudflare の IP に届かず、npm の registry に届かないため採用しない。
- **不採用案**: イメージを Workers Static Assets で配信する案は、単一ファイルの 25 MiB の上限を超え、Range リクエストに 200 を返すため採用しない。
- **受け入れた制約**: JSPI 非対応ブラウザでは起動できない。
- **受け入れた制約**: 訪問者のシェルからは、`https://` の URL、`POST`、TCP の通信が通らない。
- **受け入れた制約**: 許可したホストの一覧とイメージを作成するスクリプトを維持し、Alpine、Node、Go の更新のたびにイメージを作り直す。

## 見直す条件

- unkernel のバージョンが上がって `fetchRoutes` の振る舞いが変わったときは、外部への通信の通し方を決め直す。
- 費用を掛けずにサーバーを持たない条件が変わったときは、Wisp の server を置く案を決め直す。

## 関連

- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [実行環境のつなぎの Design Doc](../../packages/runtime-bridge/DesignDoc.md)
- [node-runtime-with-unkernel](../../packages/node-runtime/adr/node-runtime-with-unkernel.md)
- [no-reader-identity](no-reader-identity.md)
- [subdomains-and-workers](subdomains-and-workers.md)
- [ide-and-shell-bridge](ide-and-shell-bridge.md)
- 出典: [unkernel](https://www.npmjs.com/package/unkernel)
- 出典: [Cloudflare Workers: TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)
