# apps/runtime-images

`runtime-images.fukuemon.dev` の Worker。  
R2 バケットのイメージを Node のペインの unkernel に返す。  
設計は [packages/node-runtime/DesignDoc.md](../../packages/node-runtime/DesignDoc.md#イメージの配信) にある。

## 環境

| 項目                    | prod                                      | dev                               |
| ----------------------- | ----------------------------------------- | --------------------------------- |
| Worker                  | `fukuemon-dev-runtime-images`             | `fukuemon-dev-runtime-images-dev` |
| custom domain           | `runtime-images.fukuemon.dev`（定義なし） | `dev-runtime-images.fukuemon.dev` |
| R2 バケット             | `fukuemon-dev-runtime-images`             | `fukuemon-dev-runtime-images-dev` |
| 許可する play の origin | `https://play.fukuemon.dev`               | `https://dev-play.fukuemon.dev`   |

- `prod` の custom domain（`runtime-images.fukuemon.dev`）は Terraform に定義が無い。
  - `prod` で公開するときは、Worker を配信した後に `infra/cloudflare/workers_domain.tf` へ定義を追加して apply する。
- `dev` では、古い Worker `fukuemon-dev-shell-dev`（`dev-shell.fukuemon.dev`）も動いているが、プレイグラウンドは `dev-runtime-images.fukuemon.dev` を読む。
  - 古い Worker は CI から配信されない。
  - `dev` に配信するイメージを追加するときは、`fukuemon-dev-runtime-images-dev` と `fukuemon-dev-shell-images-dev` の両方のバケットに置く。

## 返すパス

R2 のキーは、URL のパスから先頭の `/` を除いた文字列である。

| パス（`/images/` の下）                       | `Content-Type`                    | `Content-Encoding` | `Cache-Control`                       |
| --------------------------------------------- | --------------------------------- | ------------------ | ------------------------------------- |
| `os/node/<os-id>/pruned.erofs`                | `application/octet-stream`        | 付けない           | `public, max-age=31536000, immutable` |
| `nm/<material-id>/<nm-id>/nm-pb.erofs`        | `application/octet-stream`        | 付けない           | `public, max-age=31536000, immutable` |
| `kernel/<unkernel-version>/unkernel-smp.wasm` | `application/wasm`                | `br`               | `public, max-age=31536000, immutable` |
| 各 ID の下の `NOTICE.md`                      | `text/markdown; charset=utf-8`    | 付けない           | `public, max-age=31536000, immutable` |
| 各 ID の下の `sbom.json`                      | `application/json; charset=utf-8` | 付けない           | `public, max-age=31536000, immutable` |
| `node/<material-id>.json`                     | `application/json; charset=utf-8` | 付けない           | `no-cache`                            |

- `GET`、`HEAD`、`OPTIONS` だけを受け付ける。ほかの method は 405 を返す。
- `%`、`..`、空のセグメントを含むパスは 400 を返す。対象外のパスは 404 を返す。
  - `\` と `%2e%2e` は、`Request` が解析時に `/` とドットのセグメントへ正規化することがある。正規化後のキーが許可するパターンに一致したときだけ、そのキーを返す。
  - 別のキーを読むことはない。キーは許可するパターンに一致した文字列だけとする。
- `immutable` なパスの `GET` は、条件ヘッダが無く `Range` 無しか単純範囲のとき、事前の `head` なしで `get` の 1 往復で返す。
  - 条件ヘッダは `If-None-Match` と `If-Range` を指し、単純範囲は `bytes=start-end` と `bytes=start-` を指す。
  - 範囲外（開始位置がオブジェクトのサイズ以上）は、通常は `get` が例外を投げ、`head` 経由で 416 と `Content-Range: bytes */<size>` を返す。本文が返った場合に限り、ストリームを閉じて 416 と `Content-Range: bytes */<size>` を返す。
  - そのほか `get` が例外を投げたときや本文が無いときも、`head` 経由の経路へフォールバックする。
- `HEAD`、`no-cache` の JSON、条件ヘッダ付き、suffix Range や不正な `Range` では、R2 の `head` を先に呼ぶ。
  - `head` で得たサイズ、`httpEtag`、`uploaded` を使い、`If-None-Match`、`Range`、`If-Range` を Worker が判定する。
  - `If-None-Match` が一致すると 304 を返す。
  - 正しい `Range` は 206 と `Content-Range` で返し、範囲外は 416 と `Content-Range: bytes */<size>` で返す。
  - `If-Range` は、強い `ETag` の完全一致か `Last-Modified` と同じ時刻のときだけ範囲を返す。一致しないときは 200 で全体を返す。
  - R2 の `get` には、決めた範囲と、`head` で取得した ETag を使った `onlyIf` を渡す。
  - `onlyIf` に一致せず本文が返らないとき（`head` の後にオブジェクトが入れ替わったとき）は、`head` から 1 回だけやり直す。
  - やり直しでも入れ替わっていたときは、`Retry-After: 1` と `Cache-Control: no-store` を付けた 503 を返す。
- カーネルは Brotli で圧縮済みのため、`Response` に `encodeBody: "manual"` を渡し、Workers が二重に圧縮しないようにする。
- `ETag` は強い形で返し、`Last-Modified` と `Accept-Ranges: bytes` を付ける。
- `Origin` が `ALLOWED_ORIGIN` と完全に一致したときだけ、`Access-Control-Allow-Origin` と `Access-Control-Expose-Headers` を返す。`Vary: Origin` は常に返す。
- preflight は 204 を返す。許可する origin には、`Access-Control-Allow-Methods`、`Access-Control-Allow-Headers`、`Access-Control-Max-Age` を付ける。

## 実際の Cloudflare での未確認の項目

次の項目は、自動テストのフェイクでは確認できない。  
項目 1〜10 は、バケットに印を付けたファイルを置いて `dev-runtime-images.fukuemon.dev` に対して確認する。  
項目 11 は、`prod` の初回の配信で確認する。

1. 強い `ETag` が返り、`W/` が付かない。
   - `curl -sI https://dev-runtime-images.fukuemon.dev/images/os/node/<os-id>/pruned.erofs`
2. エッジが `.erofs` を自動で圧縮せず、`Accept-Encoding: gzip, br` を送っても `Content-Encoding` が付かない。
   - `curl -sI -H 'Accept-Encoding: gzip, br' https://dev-runtime-images.fukuemon.dev/images/os/node/<os-id>/pruned.erofs`
3. 範囲取得で 206 と `Content-Range` が返り、`If-Range` の一致で 206、不一致で 200 になる。
   - `curl -s -o /dev/null -D - -H 'Range: bytes=0-99' <URL>`
   - `curl -s -o /dev/null -D - -H 'Range: bytes=0-99' -H 'If-Range: <ETag>' <URL>`
4. カーネルに `Content-Encoding: br` が付き、エッジが展開も再圧縮もせず、`Content-Length` が圧縮後のサイズになる。

   ```sh
   curl -s --compressed -o /dev/null -D - \
     https://dev-runtime-images.fukuemon.dev/images/kernel/<unkernel-version>/unkernel-smp.wasm
   ```

   - `Accept-Encoding` を送らない取得でも、`Content-Length` と本文のサイズを比較する。

5. 許可する origin の preflight が 204 になり、許可しない origin には `Access-Control-Allow-Origin` が付かない。
   - `curl -s -o /dev/null -D - -X OPTIONS -H 'Origin: <origin>' <URL>`
   - `<origin>` には、`https://dev-play.fukuemon.dev` と別の値の両方を入れる。
6. Worker のレスポンスに `CF-Cache-Status` が出るか。出ないなら、全てのリクエストが R2 を呼ぶ。
   - `CF-Cache-Status: HIT` が出る場合は、`Vary: Origin` により origin ごとにキャッシュが分かれる。
7. 本物のブラウザで、`dev-play.fukuemon.dev` から unkernel の起動が、初回と再訪の両方で成功する。
8. R2 の `get` の `onlyIf.etagMatches` が、引用符を外した ETag を取り、合わないと本文を返さない。
   - ローカルのエミュレーター（`wrangler dev --local`）では確認済み。実際の R2 は未確認。
9. `encodeBody: "manual"` で、実際のエッジがカーネルを展開も再圧縮もしない。
   - ローカルのエミュレーターでは、本文が R2 のバイト列と一致し、`Range` の長さが圧縮後の位置になることを確認した。
10. `%2e%2e` と `\` を含む URL が、実際のエッジでどう届くか。
    - `curl --path-as-is` で確認する。
11. `prod` の初回の deploy が、deploy 用の token と `--experimental-provision=false` で失敗しない。
