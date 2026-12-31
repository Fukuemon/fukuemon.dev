---
type: feature-design
title: 実行環境のイメージの配信
description: R2 のイメージを Node の実行環境に返す Worker の目的、範囲、パス、制約
status: draft
governs:
  - apps/runtime-images/
verified_commit: unverified
---

# 実行環境のイメージの配信

## Purpose

`apps/runtime-images` は、R2 バケットに置いた実行環境のイメージと関連ファイルを、ブラウザ内で動く Node の実行環境（unkernel）へ返す Cloudflare Worker である。  
ホスト名は、本番が `runtime-images.fukuemon.dev`、開発が `dev-runtime-images.fukuemon.dev` である。

- ルートの ADR: [shell-pane-with-unkernel](../../docs/adr/shell-pane-with-unkernel.md)

全体の構成は [fukuemon.dev Design Doc](../../docs/design/DesignDoc.md#architecture) に、本番と開発の配信状況は [インフラの構成](../../docs/guide/infrastructure.md) にある。  
環境ごとの設定、返すパスのヘッダと取得処理、イメージとソースの控えの更新手順は [README](README.md) にある。

## Scope

対象は次のとおり。

- R2 バケットに置いた OS イメージ、教材ごとの `node_modules` イメージ、カーネル、起点 JSON、`NOTICE.md`、`sbom.json`、コピーレフトの部品のソースの控えを `/images/` 配下で返す Worker
- イメージ生成時に著作権表示、ライセンス文書、SBOM、ソースの控えをそろえる規則

R2 バケットと Worker は、計画中のシェルのペイン（未実装）と共有し、イメージファイルは共有しない。

- ルートの ADR: [shell-pane-with-unkernel](../../docs/adr/shell-pane-with-unkernel.md)

対象外は次のとおり。

- Node の実行環境の起動、OPFS ディスクの管理、マウント。[Node の実行環境の Design Doc](../../packages/node-runtime/DesignDoc.md) で扱う。
- プレビューの中継と Service Worker。[プレビューの中継の Design Doc](../preview/DesignDoc.md) で扱う。
- シェルのペイン向けの distro イメージと `/fetch/` の中継（未実装）。
- R2 バケットの作成と custom domain の定義。[基盤の Design Doc](../../infra/DesignDoc.md) で扱う。

## Structure and Flow

次の図は、ブラウザ内の Node の実行環境が Worker を通して R2 バケットからイメージと起点 JSON を取得する構成を示す。

```mermaid
flowchart LR
    play["play.fukuemon.dev<br/>Node の実行環境（unkernel）"]
    worker["Worker<br/>apps/runtime-images"]
    r2["R2 バケット<br/>実行環境のイメージ"]
    play -->|"HTTPS（GET / HEAD / OPTIONS、Range、CORS）"| worker
    worker -->|"get / head"| r2
```

Worker が `/images/` 配下で返す各パスの中身は次のとおり。  
パスごとの `Content-Type`、`Content-Encoding`、`Cache-Control`、R2 の `get` と `head` の分岐、206・416・304・503 の応答は [README の返すパス](README.md#返すパス) にある。

| パス（`/images/` の下）                               | 中身                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| `os/node/<os-id>/pruned.erofs`                        | 教材で共有する OS イメージ                                   |
| `nm/<material-id>/<nm-id>/nm-pb.erofs`                | 教材ごとの `node_modules` と事前バンドル                     |
| `kernel/<unkernel-version>/unkernel-smp.wasm`         | Brotli で圧縮したカーネル                                    |
| 各 ID の下の `NOTICE.md`                              | 各イメージの著作権表示、ライセンス全文、ソースの入手先       |
| 各 ID の下の `sbom.json`                              | 各イメージの CycloneDX 形式の SBOM                           |
| `sources/<組>/<バージョン>-<SHA-256 の先頭 8 桁>.tar` | コピーレフトの部品のソースの控え                             |
| `node/<material-id>.json`                             | 現在の `os-id`、`nm-id`、サイズ、SHA-256、`NOTICE.md` のパス |

- `<os-id>` と `<nm-id>` は、元のバージョンと SHA-256 の先頭 8 桁から作る。
- `<material-id>` は、サンプルでは `sample` の ID、記事の教材では埋め込み ID の `/` を `.` に替えた値にする。
  - この対応は `apps/playground` の `src/domain/project/material-id.ts` で扱う。
- 起動の起点は `node/<material-id>.json` だけにする。ファイルのパスはこの JSON から決める。
- 1 往復の `get` 経路と `head` 経由の経路のどちらでも、`httpEtag` を強い `ETag`、`uploaded` を `Last-Modified` で返す。

## Constraints

- 配信するイメージは書き換えず、更新は新しいパスに置く。同じパスで `ETag` と `Last-Modified` が変わると、Range で取り寄せた断片が異なるバージョンのものになるため。
- `.erofs` は zstd で圧縮済みのため、`application/octet-stream` で返し、`Content-Encoding` を付けない。付けると `ETag` が弱くなるか、`Range` のバイト位置が圧縮後の位置になる。
  - 出典: [Cloudflare: Using ETag Headers with Cloudflare](https://developers.cloudflare.com/cache/reference/etag-headers/)
- play の origin から読み込むため CORS ヘッダを返し、`Access-Control-Max-Age` で preflight の結果を保持させる。返すヘッダの値は `apps/runtime-images/src/cors.ts` にある。
  - 出典: [Cloudflare R2: Configure CORS](https://developers.cloudflare.com/r2/buckets/cors)
- カーネル、BusyBox、Alpine のパッケージ、`node_modules` の依存は、GPL-2.0-only を含む複数のライセンスで配布する。イメージ作成スクリプトが、各 ID の隣に `NOTICE.md` と `sbom.json`（パッケージ名、バージョン、ライセンス、ソースの入手先）を作成する。プレイグラウンドのライセンスページは、この 2 つと unkernel のソースのタグ、Alpine のソースの場所へリンクする。
  - 出典: [unkernel の THIRD-PARTY.md](https://github.com/pithings/unkernel/blob/main/THIRD-PARTY.md)
  - 配布ファイルに無い著作権表示と文書は、`scripts/unkernel-license-overrides/overrides.json` と `texts/` から補う。
  - `scripts/build-unkernel-images.mts` は引数なしでこのディレクトリを常に読む。
  - `overrides.json` の 1 件は purl の 1 つに対応し、バージョンが違う部品には当てない。
  - カーネルの部品は `unkernel` のバージョンも一致するときだけ当てる。
  - 配布ファイルから取れた著作権表示と文書は、上流のコピーで置き換えない。
  - 文書のコピーと `overrides.json` の SHA-256 が一致しないときは、生成を失敗にする。
  - カーネルの BusyBox の aports のリンクは `aportsCommit` で固定し、`unkernel` のバージョンが変わるとブランチの先頭のリンクに戻る。
  - OS と `node_modules` の `NOTICE.md` は、そのイメージの組み立てスクリプトを案内する。
- コピーレフトの部品のソースの控えは、組ごとの tar として `/images/sources/<組>/<バージョン>-<SHA-256 の先頭 8 桁>.tar` で配信する。
  - Worker は `apps/runtime-images/src/route.ts` の `SOURCE_GROUPS` にある 10 組だけを許可する。
  - 組、バージョン、コミット、取得元の URL、各ファイルの SHA-256、tar のサイズと SHA-256 は `scripts/unkernel-sources.json` にまとめる。
  - tar は `node scripts/build-unkernel-sources.mts --out <出力先> [--sources-dir <dir>]` で作成する。
  - ファイルまたは作成した tar が一覧と一致しないときは、作成を失敗にする。
  - tar は名前順の ustar 形式にし、時刻と所有者を 0、権限を 0644 に固定し、中の圧縮ファイルは再圧縮しない。
  - `NOTICE.md` に「ソースの控え」のセクションを足し、カーネルの組は `unkernel` のバージョンが一致するときだけ当てる。
  - 一部のファイルから取った著作権表示を載せる部品には、取得元とソースの控えへのリンクを併記する。
  - Linux の生成後の `.config` は上流が公開していないため、ソースの控えには含めない。
  - R2 へ配置するときは、`/images/sources/` のパスの許可が Worker のコードにあるため、`SOURCE_GROUPS` に組を追加した場合に Worker の配信が成功したことを確認してからソースの控えの tar を置く。
  - `NOTICE.md` は、tar の URL が 200 を返すことを確認した後に反映する。

## Open Questions

### 未確認の項目

- R2 と Worker が、強い `ETag`、`Last-Modified`、`Range`、CORS を実際のヘッダで満たすかは未確認。確認項目は [README の実際の Cloudflare での未確認の項目](README.md#実際の-cloudflare-での未確認の項目) にある。

### 未実装

- シェルのペイン向けの distro イメージと `/fetch/` の中継（[Scope](#scope)）
