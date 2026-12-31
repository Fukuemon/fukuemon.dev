---
type: feature-design
title: プレビューの中継
description: 別の origin の中継ページと Service Worker の目的、範囲、流れ、メッセージ、制約
status: draft
governs:
  - apps/preview/
verified_commit: unverified
---

# プレビューの中継

## Purpose

`apps/preview` は、Node の実行環境（unkernel）のプレビュー用の中継ページと Service Worker を配信する Cloudflare Worker である。  
プレビューをツールページ（`play.fukuemon.dev`）と同じサイトの兄弟サブドメインに置く。  
ホスト名は、本番が `preview.fukuemon.dev`、開発が `dev-preview.fukuemon.dev` である。

- packages/node-runtime の ADR: [preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)

全体の構成は [fukuemon.dev Design Doc](../../docs/design/DesignDoc.md#architecture) に、本番と開発の配信状況は [インフラの構成](../../docs/guide/infrastructure.md) にある。  
環境ごとの設定値、配信するパス、ビルドと配信の手順は [README](README.md) にある。

## Scope

対象は次のとおり。

- 中継ページ（`/__relay/<port>`）、中継ページのスクリプト、Service Worker（`/__uk/sw.js`）、WebSocket の差し替えスクリプト（`/__uk/ws-shim.js`）を配信する Worker
- ツールページ、中継ページ、Service Worker、プレビュー iframe の間のリクエストとレスポンスの中継の流れとメッセージの取り決め
- ポートと中継ページの選び方、スコープ外の URL の戻し方、アクセス制御

対象外は次のとおり。

- ツールページからゲストへの HTTP/1.1 リクエストと Cookie の扱い。[Node の実行環境の Design Doc](../../packages/node-runtime/DesignDoc.md#http-のリクエストと-cookie) で扱う。
- 実行環境のイメージの配信。[実行環境のイメージの配信の Design Doc](../runtime-images/DesignDoc.md) で扱う。
- custom domain の定義。[基盤の Design Doc](../../infra/DesignDoc.md) で扱う。

## Structure and Flow

次の図は、ツールページが中継ページを開き、プレビュー iframe のリクエストと WebSocket をゲストのサーバーへ中継する流れを示す。

```mermaid
sequenceDiagram
  participant T as ツールページ
  participant R as 中継ページ（プレビューの origin）
  participant F as 中継ページの中のプレビューの iframe
  participant W as Service Worker
  participant G as ゲストの Vite

  T->>R: ① 中継ページを iframe で開く
  R->>W: ② Service Worker を登録する
  T->>R: ③ preview:open でプレビューの URL を渡す
  R->>F: ④ Service Worker が有効になってから URL を iframe の src にする
  F->>W: ⑤ ページと資源をリクエストする
  W->>R: ⑥ リクエストを MessagePort と一緒に渡す
  R->>T: ⑦ postMessage でリクエストを渡す
  T->>G: ⑧ Cookie を付け、vm.connect の上の HTTP/1.1 でリクエストする
  G-->>T: レスポンス
  T-->>R: レスポンス
  R-->>W: レスポンス
  W-->>F: COEP と CORP を足し、WebSocket の差し替えスクリプトを挿入したレスポンス
  R->>T: ⑨ 内側の iframe の load で preview:loaded を送る
  opt HMR の WebSocket
    F->>R: 差し替えた WebSocket が postMessage で送る
    R->>T: postMessage で渡す
    T->>G: vm.connect でポートに接続する
  end
```

※ 丸数字は、毎回通る順を表す。

- Service Worker はゲストのレスポンスに `Cross-Origin-Embedder-Policy: require-corp` と `Cross-Origin-Resource-Policy: cross-origin` を付ける。ツールページが cross-origin isolated のため、iframe の文書にも COEP が必要。
- Service Worker が動く前の中継ページの文書にも、Worker が同じ 2 つのヘッダを返す。
- Service Worker は、遷移のレスポンスが UTF-8 か `charset` 指定の無い HTML のときに、WebSocket を `postMessage` に差し替えるスクリプトを追加する。コンソール記録のスクリプトは追加せず、ツールページ側（`packages/node-runtime/src/unkernel/`）が HTML に挿入する。
- `/` で始まる `Location` は、ツールページが `/__uk/<port>` 配下のパスに書き換える（[HTTP のリクエストと Cookie](../../packages/node-runtime/DesignDoc.md#http-のリクエストと-cookie)）。
- ゲストが `http://127.0.0.1:<port>/x` の形の絶対 URL を `Location` に返すと、プレビューは origin の外へ移動する。
- ツールページへ渡す `OpenPort` の `url` は `https://<プレビューの origin>/__uk/<port>/` にする。ポートはクエリでなくパスに入れ、ツールページの origin はクエリで渡さない。
  - 中継ページは Service Worker のスコープ外にある `/__relay/<port>` に置く。Service Worker は `/__uk/` をスコープにし、中継ページ内のプレビュー iframe は `/__uk/<port>/<path>` を開く。
  - `apps/playground` の `toAssignedUrl` は、`port.url` のパス接頭辞 `/__uk/<port>/` を残し、欄のパスを接頭辞の後ろにつないだ URL を返す。`initialPath` は接頭辞を除いたパスとクエリを欄に出す。
- `OpenPort` の `relayUrl` は、中継ページの絶対 URL `https://<プレビューの origin>/__relay/<port>` にする。

### PortFrame と中継ページの読み込み

`PortFrame` と中継ページは次の順でやり取りする。

1. `PortFrame` の iframe が `relayUrl` を開く。
2. iframe の `load` で、`PortFrame` は `attachPreview` でウィンドウを登録してから、`{ type: "preview:open", url }` を中継ページの origin を宛先にして送る。`url` は `toAssignedUrl` が返した URL。
3. 中継ページは、ページの `load` までに `preview:open` の受信を登録し、Service Worker が有効になるまで `url` を保持してから、内側のプレビュー iframe の `src` に設定する。
   - 中継ページは Service Worker のスコープ外にあり、`navigator.serviceWorker.ready` は解決しないため、登録結果の `statechange` で `activated` を待つ。
   - `url` は、中継ページと同じ origin で、パスが `/__uk/<そのページのポート>/` で始まるものだけを受ける。
4. 内側の iframe の読み込みが完了したら、中継ページは `{ type: "preview:loaded" }` をツールページの origin を宛先にして送る。
5. `PortFrame` は、開いた中継ページの `contentWindow` と origin の両方が一致する `preview:loaded` を受けたときに、`PREVIEW_TIMEOUT_MS` の判定で読み込み完了とする。
   - 画面遷移のリクエストが失敗した読み込みの通知（接続の失敗、本文の途中の切断、期限切れ、返事の前の通知）は、起動の段階で覆っている間は読み込み完了にせず、時間切れにする。
   - サーバーが返した 4xx と 5xx は読み込み完了とする。

### アクセス制御とスコープ外の URL

環境ごとの許可する origin と配信するパスは [README](README.md#環境) にある。

- ポートは origin では識別できないため、中継ページごとの `contentWindow` で識別する。
- 中継ページは、ツールページの origin をクエリから受けない。固定の一覧に含まれる origin から最初のメッセージを受けたときに、その origin を確認済みとして使う。
- Worker は、中継ページに `Content-Security-Policy: frame-ancestors` を返し、ツールページとそれを埋め込む記事の origin だけを祖先にできるようにする。
  - `frame-ancestors` は全ての祖先を照合するため、記事の origin が無いと記事の埋め込みで表示されない。
  - 記事の origin からのメッセージは受けない。
- スコープ外の URL（絶対パスのリンク遷移とリダイレクト、`history.pushState` 後の再読み込み）は Worker に届く。
  - Worker は、`Referer` が同じ origin の `/__uk/<port>/` か `/__relay/<port>` なら、`/__uk/<port>/<path>` へ 307 で戻す。
  - `Referer` でポートが決まらない iframe の `GET` 遷移には、404 の HTML を返す。ほかのメソッドは本文を失うため戻さない。HTML のスクリプトは親の中継ページの `/__relay/<port>` を読み、`/__uk/<port>/<path>` へ `location.replace` する。親が中継ページでないときは何もしない。
- Service Worker は、`destination` が `iframe` でない遷移を 403 にする。タブで開く遷移のほか、ゲストの `<object>`、`<embed>`、`<frame>` の文書も表示しない。
  - レスポンスには `frame-ancestors 'self'` とツールの origin、記事の origin を追加する。Worker はこの値を `/__uk/sw.js` の先頭で渡す。
- 中継ページが受けるメッセージは、確認済みのツールページの `window.parent` からのものと、中継ページ内のプレビュー iframe の `contentWindow` からのものだけにする。ツールページが受けるメッセージは、開いた中継ページの `contentWindow` からのものだけにする。
- プレビューの origin に置くのは Service Worker と中継ページだけで、シークレットは置かない。
- `isPreviewUrl` が https と別の origin を確認する条件は変えない。
- 自己署名証明書の https の別 origin と Chrome の試作では、COEP、複数のポート、絶対パスのサブリソース（`clientId` からポートを決める）、HMR の WebSocket、コンソールの 2 段転送が動作する。

### ポートと中継ページの選び方

Service Worker は、同じ origin の全てのタブで 1 つである。  
リクエストごとに、ポートと中継ページを次のとおり選ぶ。

- ポートは、URL の `/__uk/<port>/`、リクエストしたクライアント、`Referer` の順に決める。クライアントのポートは、記憶した経路があればそのポート、無ければクライアントの URL から読む。
- 中継ページは自分の URL に `?r=<乱数>` を付ける。中継ページには `Referrer-Policy: same-origin` を返し、内側の iframe の最初の遷移の `Referer` にこの値が載るようにする。
- 一度選んだ中継ページは、リクエストしたページの `clientId` ごとに、中継ページのクライアント ID で記憶する。
  - 記憶した中継ページが無くなったときは、別のページに渡さず 504 にする。
  - 遷移リクエストに遷移元の `clientId` があるときは、遷移先も同じ中継ページにする。
- Service Worker は、記憶した `clientId` を `{ type: "relay:claim", clientIds }` で中継ページに通知する。遷移では遷移先の `resultingClientId` も通知する。
  - 中継ページは、通知された ID を新しいものから 1000 件まで記憶し、`relay:who` の応答の `clientIds` に含める。
  - リクエストを出したページの ID を通知するのは、そのページの URL が渡す先と同じポートの `/__uk/<port>/` を持つときだけ。`resultingClientId` にはこの条件を付けない。
  - URL が `/__uk/` の外にあるページの ID は、どの中継ページも記憶していなければ結び付け直さない。通知された ID が 1000 件を超えて忘れられたページが当たる。
  - `blob` の URL の Worker と `srcdoc` の iframe の ID も結び付け直さない。これらのクライアントからの、URL にポートが無いリクエストは 404 になる。
- 記憶していない `clientId` のリクエストでは、中継ページに `relay:who` で問い合わせる。
  - URL が `/__uk/<port>/` を持つときは、そのポートの中継ページだけに問い合わせる。1 つ以下なら問い合わせずに進む。
  - URL からポートが分からないときは、ポートを決める前に全ての中継ページに問い合わせる。
  - その ID を持つと答えたページがあれば、そのページとポートを選び直して記憶する。この選び方は、以下の `?r=` と URL の一致より先である。
  - 持つページが答えた時点で進む。どのページも持たないときは、全ての応答を最大 30 秒待ってから以下の順で選ぶ。
- 同じポートの中継ページが 1 つのときは、問い合わせずにそれを選ぶ。
- 同じポートの中継ページが複数あり、`Referer` に `?r=` があるときは、その識別子のページにだけ渡す。応答は 30 秒まで待ち、一致するページが無ければ 504 にする。
- `?r=` が無いときは、1 秒以内に答えた中継ページのうち、内側の iframe の URL（ハッシュを除く）が、リクエストしたクライアントの URL と一致するページを選ぶ。  
  クライアントの URL が分からないときと、別のポートの中継ページを記憶しているときは、代わりに `Referer` と比べる。  
  どれも一致しなければ、答えた中継ページのうち最後のものを選ぶ。  
  どのページも答えなければ 504 にする。

### メッセージ

リクエストとレスポンスの型は `apps/preview/src/protocol.ts` にある。  
WebSocket のメッセージの形は、`packages/node-runtime/src/unkernel/preview.ts` と `apps/preview/src/client/ws-shim.ts` の実装にある。  
ツールページ側の処理は `packages/node-runtime/src/unkernel/preview.ts` にある。  
ツールページは、送信元の中継ページの `contentWindow` でポートを識別する。

- `body` は Transferable として渡す。
- WebSocket のツールの `close` に `code` が無いときは異常終了（1006）にする。
- `navigate` が `true` で、レスポンスが UTF-8 か `charset` 指定の無い `text/html` のときだけ、ツールページはコンソール記録のスクリプトを挿入する。`navigate` が `false` のとき（省略された場合を含む）は、レスポンスを書き換えない。
  - 挿入する位置は `<head>` の直後、無ければ doctype の直後、どちらも無ければ先頭である。コメント内の `<head>` と doctype は数えない。
- 本文はまとめて 1 回で送り、ストリーミングしない。Server-Sent Events のように終わらないレスポンスは扱えない。
  - 本文と時間の上限は、[HTTP のリクエストと Cookie](../../packages/node-runtime/DesignDoc.md#http-のリクエストと-cookie) にある。
- 中継ページが無いか、30 秒で応答が無いときは Service Worker が 504 を返す。`{ error }` または形式の異なる応答には 502 を返す。
- 差し替える WebSocket は、プレビューの origin と同じホストへの接続だけ。

## Constraints

- 「別のタブで開く」ボタンは出さない。直接開いたタブには中継ページが無いため。
  - 中継ページを使うポートには、別のタブでプレビューを開く経路を作らない。
- 差し替えた WebSocket の `bufferedAmount` は、`Blob` の変換を待つデータと、閉じ始めた後の `send` のバイト数である。
- 同じ origin のプレビューは、ポートが違っても互いの保存領域に届く。
- ほかのサイトがプレビューの URL を iframe で開くと、`frame-ancestors` で表示は止まる。  
  リクエストがゲストに届くかは、ブラウザのストレージ分割に依存する。  
  ストレージを分割するブラウザでは、別のサイトの iframe から Service Worker に届かない。  
  同じサイトのページが開く iframe からのリクエストは、ゲストに届く。
- 次の場合は、別のタブにリクエストが渡ることがある。
  - 同じポートを 2 つのタブで開いた状態で、プレビュー内のページが遷移か再読み込みを行う。
    - 遷移元の `clientId` が遷移リクエストに載るのは、確認した 3 つのブラウザのうち Chromium だけ。Firefox と WebKit は内側の iframe の URL で識別するため、同じ URL を表示するタブではどちらか一方に決まる。
    - `history.pushState` 後の再読み込みでは、遷移元が戻るための HTML ページに替わり、そのページの ID はどの中継ページも持たない。Chromium でも遷移元を引き継げない。
    - Firefox は `history.pushState` 後の再読み込みの `Referer` に前の URL を残すため、別のタブが前の URL を表示していると、そのタブになる。
  - ブラウザが Service Worker を停止した後に、`clientId` の無い遷移リクエストが届く。記憶した ID で識別できないため、停止していないときと同じく `?r=` と URL で選ぶ。
  - プレビュー内の入れ子の iframe がリクエストを送る。

## Open Questions

- `apps/preview` の実装は、ローカル環境の http の 2 つの origin と Playwright の Chromium、Firefox、WebKit で、模擬のツールページを使って中継と遷移の動作を確認した。  
  ツールページ側は実装済みだが、組み合わせた動作は未確認である。  
  https、実際の証明書の別 origin、記事の埋め込み、製品版の Chrome・Safari・Firefox での動作も未確認である。[Structure and Flow](#structure-and-flow)（確認項目は [README の未確認の項目](README.md#未確認の項目) にある）
- Service Worker の停止後に元の中継ページへ届くことは、ローカル環境の Chromium と Firefox で確認した。WebKit で停止させた後の動作は未確認。[ポートと中継ページの選び方](#ポートと中継ページの選び方)
