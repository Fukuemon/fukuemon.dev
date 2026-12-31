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
  - `prod` の初回だけは `main` へのマージの前にローカル環境から配信する。  
    手順は [context/operations/deploy.md](../../context/operations/deploy.md#本番の-runtime-images-と-preview-の初回作成) にある。

## 返すパス

R2 のキーは、URL のパスから先頭の `/` を除いた文字列である。

| パス（`/images/` の下）                               | `Content-Type`                    | `Content-Encoding` | `Cache-Control`                       |
| ----------------------------------------------------- | --------------------------------- | ------------------ | ------------------------------------- |
| `os/node/<os-id>/pruned.erofs`                        | `application/octet-stream`        | 付けない           | `public, max-age=31536000, immutable` |
| `nm/<material-id>/<nm-id>/nm-pb.erofs`                | `application/octet-stream`        | 付けない           | `public, max-age=31536000, immutable` |
| `kernel/<unkernel-version>/unkernel-smp.wasm`         | `application/wasm`                | `br`               | `public, max-age=31536000, immutable` |
| 各 ID の下の `NOTICE.md`                              | `text/markdown; charset=utf-8`    | 付けない           | `no-cache`                            |
| 各 ID の下の `sbom.json`                              | `application/json; charset=utf-8` | 付けない           | `no-cache`                            |
| `sources/<組>/<バージョン>-<SHA-256 の先頭 8 桁>.tar` | `application/x-tar`               | 付けない           | `public, max-age=31536000, immutable` |
| `node/<material-id>.json`                             | `application/json; charset=utf-8` | 付けない           | `no-cache`                            |

- `GET`、`HEAD`、`OPTIONS` だけを受け付ける。ほかの method は 405 を返す。
- `sources/<組>/` は、`apps/runtime-images/src/route.ts` の `SOURCE_GROUPS` に列挙した 10 組の名前だけを許可する。
- `%`、`..`、空のセグメントを含むパスは 400 を返す。対象外のパスは 404 を返す。
  - `\` と `%2e%2e` は、`Request` が解析時に `/` とドットのセグメントへ正規化することがある。正規化後のキーが許可するパターンに一致したときだけ、そのキーを返す。
  - 別のキーを読むことはない。キーは許可するパターンに一致した文字列だけである。
- `immutable` なパスの `GET` は、条件ヘッダが無く `Range` 無しか単純範囲のとき、事前の `head` なしで `get` の 1 往復で返す。
  - 条件ヘッダは `If-None-Match` と `If-Range` を指し、単純範囲は `bytes=start-end` と `bytes=start-` を指す。
  - 範囲外（開始位置がオブジェクトのサイズ以上）は、通常は `get` が例外を投げ、`head` 経由で 416 と `Content-Range: bytes */<size>` を返す。本文が返った場合に限り、ストリームを閉じて 416 と `Content-Range: bytes */<size>` を返す。
  - そのほか `get` が例外を投げたときや本文が無いときも、`head` 経由の経路へフォールバックする。
- `HEAD`、`no-cache` のオブジェクト（起点 JSON、`NOTICE.md`、`sbom.json`）、条件ヘッダ付き、suffix Range や不正な `Range` では、R2 の `head` を先に呼ぶ。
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

## イメージを更新するとき

### 著作権表示とライセンス文書を補う

イメージの生成では、`scripts/build-unkernel-images.mts` に `--require-os-licenses npm,simdutf,icu-libs,icu-data-en,sqlite-libs` を渡す。  
GPL、LGPL、AGPL の部品に控えの組が無いと、生成は「`<名前> <バージョン>`: ソースの控えがない」で失敗し、`NOTICE.md` はできない。  
`(MIT OR GPL-3.0-or-later)` のように GPL 以外を選べる式の部品も、控えの組が無いと失敗する。  
MPL の部品は対象外である。  
GPL と LGPL の部品のバージョンか `unkernel` を更新するときは、先に「ソースの控えを更新する」の一覧を直す。

1. 生成した `NOTICE.md` で「配布ファイルに著作権の表示なし」となった部品を確認する。
   - バージョンが変わった部品は `scripts/unkernel-license-overrides/overrides.json` に一致しないため、ここに出る。
2. 上流の本体を aports の `APKBUILD` のバージョンで取得し、`sha512sums` と照合する。
3. 文書を `scripts/unkernel-license-overrides/texts/<名前>/<元のファイル名>.txt` に、内容を変えずに置く。
4. `scripts/unkernel-license-overrides/overrides.json` に purl、著作権表示、取得元の URL、コミットかタグ、SHA-256 を書く。
   - 文書がライセンスの式の一部だけを覆うときは `"incomplete": true` を付ける。
   - `"representative": true` の部品は、新しいバージョンの `copyrightFrom` のファイルと照らして、`copyrights` と `ref` を直す。
   - `copyrightFrom` だけを持つ部品（`libcrypto3`、`libssl3`）も同じように直す。  
     `NOTICE.md` には `ref` と `copyrightFrom` が取得元として出る。
   - `musl-utils` の `copyrights` の 2 行目から 4 行目は、aports の `main/musl/getent.c`、`getconf.c`、`iconv.c` の先頭の表示である。  
     `musl` の組のコミットを替えたら照らし直す。
   - `lightningcss` と `lightningcss-linux-arm64-musl` は、npm の tarball にコンパイル前のソースがない。  
     `NOTICE.md` は `overrides.json` の `upstreamSource` から上流のタグへのリンクを出す。
     - バージョンを替えるときは、2 件の `purl`、`ref`、`upstreamSource` の `tag` と `commit` を替える。  
       コミットは `git ls-remote https://github.com/parcel-bundler/lightningcss 'refs/tags/v<バージョン>*'` で確認する。
     - `purl` が合わないと、生成は成功し、リンクと案内の行が出ない。
     - `scripts/unkernel-sources.test.mjs` のテストのバージョン（`1.33.0`）とコミットも替える。
     - 教材の lock のバージョンが `overrides.json` の `purl` か `upstreamSource.tag` と合わないと、`scripts/unkernel-sources.test.mjs` のテストが失敗する。  
       失敗の文に、lock のパスと直す値が出る。
5. `unkernel` を更新するときは、BusyBox と Linux の `unkernelVersion` を新しい値に替える。  
   BusyBox は `aportsCommit` も替える。
6. 控えの一覧と `overrides.json` の両方を直した後、`node --test scripts/unkernel-images.test.mjs scripts/unkernel-sources.test.mjs` を実行して通す。
   - `scripts/unkernel-images.test.mjs` で合わせる値は次のとおり。
     - `overrides.json` の件数のテスト（26 件）を、実際の件数に合わせる。
     - 控えの組のバージョンを替えたら、`KERNEL_VERSION` と `CLI_APK` の BusyBox のバージョンを替える。
     - `aportsCommit` を替えたら、`pinned` のコミットを替える。
     - Linux のバージョンが変わるときは、`THIRD_PARTY` の Linux のバージョンを替える。
     - zlib を替えたら、zlib のバージョンを替える。
   - `scripts/unkernel-sources.test.mjs` で合わせる値は次のとおり。
     - 控えの組のバージョンを替えたら、`VERSION` と `COPYLEFT_PURLS` を替える。
     - OpenSSL を替えたら、`libcrypto3` と `libssl3` のバージョンと、その下の正規表現を替える。

### ソースの控えを更新する

1. `scripts/unkernel-sources.json` の組のバージョン、コミット、purl、ファイルの URL と SHA-256 を新しい値に替える。
   - `unkernel` を更新するときは、`unkernelVersion` を持つ 3 組の `unkernelVersion` も替える。
2. `node scripts/build-unkernel-sources.mts --out <出力先> [--sources-dir <dir>]` で tar を作成し、失敗のメッセージに出るサイズと SHA-256 を `tar` に書く。
   - 同じコマンドをもう一度実行し、一覧と一致することを確認する。
3. 組を追加するときは、`apps/runtime-images/src/route.ts` の `SOURCE_GROUPS` にも同じ名前を追加する。
4. `pnpm --filter @fukuemon/runtime-images test` を実行して通す。  
   `node --test scripts/unkernel-images.test.mjs scripts/unkernel-sources.test.mjs` は、控えの一覧と `overrides.json` の両方を直した後に実行する。
   - `scripts/unkernel-sources.test.mjs` は `overrides.json` の代表の表示の purl も使うため、`overrides.json` を直す前は失敗する。
5. R2 へ配置する順は次のとおり。
   - `SOURCE_GROUPS` に組を追加したときは、Worker の配信が成功したことを確認する。  
     `/images/sources/` のパスの許可は Worker のコードにある。
   - ソースの控えの tar を R2 に置く。
   - tar の URL が 200 を返すことを確認する。
   - `NOTICE.md` を反映する。

## 実際の Cloudflare での未確認の項目

次の項目は、自動テストのフェイクでは確認できない。  
項目 1〜10 は、バケットに印を付けたファイルを置いて `dev-runtime-images.fukuemon.dev` に対して確認する。  
項目 11 は、`prod` への deploy workflow による初回の配信で確認する。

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
11. `prod` への deploy workflow による初回の deploy が、deploy 用の token と `--experimental-provision=false` で失敗しない。
