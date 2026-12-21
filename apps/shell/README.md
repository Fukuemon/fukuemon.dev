# apps/shell

`shell.fukuemon.dev` の Worker である。
R2 のバケットのイメージを、Node のペインの unkernel に返す。
設計は [packages/node-runtime/DesignDoc.md](../../packages/node-runtime/DesignDoc.md#イメージの配信) にある。

## 環境

| 項目                    | prod                        | dev                             |
| ----------------------- | --------------------------- | ------------------------------- |
| Worker                  | `fukuemon-dev-shell`        | `fukuemon-dev-shell-dev`        |
| custom domain           | `shell.fukuemon.dev`        | `dev-shell.fukuemon.dev`        |
| R2 のバケット           | `fukuemon-dev-shell-images` | `fukuemon-dev-shell-images-dev` |
| 許可する play の origin | `https://play.fukuemon.dev` | `https://dev-play.fukuemon.dev` |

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

- `GET`、`HEAD`、`OPTIONS` だけを受ける。ほかの method は 405 にする。
- `%`、`\`、`..`、空のセグメントを含むパスは 400 にする。対象外のパスは 404 にする。
- Worker は、R2 の `head` で大きさと `httpEtag` と `uploaded` を読み、`If-None-Match`、`Range`、`If-Range` を自分で判定する。
  - `If-None-Match` が一致すると 304 を返す。
  - 正しい `Range` は 206 と `Content-Range` で返し、範囲外は 416 と `Content-Range: bytes */<size>` で返す。
  - `If-Range` は、強い `ETag` の完全一致か `Last-Modified` と同じ時刻のときだけ範囲を返す。一致しないときは 200 で全体を返す。
  - R2 の `get` には、決めた範囲だけを渡す。
- `ETag` は強い形で返し、`Last-Modified` と `Accept-Ranges: bytes` を付ける。
- `Origin` が `ALLOWED_ORIGIN` と完全に一致したときだけ、`Access-Control-Allow-Origin` と `Access-Control-Expose-Headers` を返す。`Vary: Origin` は常に返す。
- preflight は 204 を返す。許可する origin には、`Access-Control-Allow-Methods`、`Access-Control-Allow-Headers`、`Access-Control-Max-Age` を付ける。

## 実際の Cloudflare での未確認の項目

次の項目は、自動テストのフェイクでは確認できない。
バケットに印を付けたファイルを置いて、`dev-shell.fukuemon.dev` に対して確認する。

1. 強い `ETag` が返り、`W/` が付かない。
   - `curl -sI https://dev-shell.fukuemon.dev/images/os/node/<os-id>/pruned.erofs`
2. エッジが `.erofs` を自動で圧縮せず、`Accept-Encoding: gzip, br` を送っても `Content-Encoding` が付かない。
   - `curl -sI -H 'Accept-Encoding: gzip, br' https://dev-shell.fukuemon.dev/images/os/node/<os-id>/pruned.erofs`
3. 範囲の取得で 206 と `Content-Range` が返り、`If-Range` の一致で 206、不一致で 200 になる。
   - `curl -s -o /dev/null -D - -H 'Range: bytes=0-99' <URL>`
   - `curl -s -o /dev/null -D - -H 'Range: bytes=0-99' -H 'If-Range: <ETag>' <URL>`
4. カーネルに `Content-Encoding: br` が付き、エッジが展開も再圧縮もせず、`Content-Length` が圧縮後の大きさになる。
   - `curl -s --compressed -o /dev/null -D - https://dev-shell.fukuemon.dev/images/kernel/<unkernel-version>/unkernel-smp.wasm`
   - `Accept-Encoding` を送らない取得でも、`Content-Length` と本文の大きさを比べる。
5. 許可する origin の preflight が 204 になり、許可しない origin には `Access-Control-Allow-Origin` が付かない。
   - `curl -s -o /dev/null -D - -X OPTIONS -H 'Origin: <origin>' <URL>`
   - `<origin>` には、`https://dev-play.fukuemon.dev` と別の値の両方を入れる。
6. `CF-Cache-Status` が `HIT` になっても、`Vary: Origin` により origin ごとにキャッシュが分かれる。
7. 本物のブラウザで、`dev-play.fukuemon.dev` から unkernel の起動が、初回と再訪の両方で成功する。
8. Terraform の apply の token に、R2 のバケットを作る権限があるか。
