#!/usr/bin/env bash
# workers_dev の既定は true で、書かないと *.workers.dev でも開ける (docs/adr/two-environments-dev-and-prod.md)
# ドキュメントサイトは、noindex の確認も持つ apps/docs-site/scripts/check-closed-urls.sh が見る
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
status=0

for wrangler in apps/web/wrangler.jsonc apps/playground/wrangler.jsonc apps/runtime-images/wrangler.jsonc apps/preview/wrangler.jsonc; do
  file="$ROOT/$wrangler"
  if [ ! -r "$file" ]; then
    echo "$wrangler を読めません。" >&2
    exit 1
  fi
  # ブロックコメントの中の行は、行ごとの確認では除けない
  if grep -qF '/*' "$file"; then
    echo "$wrangler にブロックコメントがあります。コメントは // で書く。" >&2
    status=1
  fi
  code="$(grep -vE '^[[:space:]]*//' "$file")"
  for key in workers_dev preview_urls; do
    if grep -qE "\"$key\"[[:space:]]*:[[:space:]]*true" <<<"$code"; then
      echo "$wrangler に $key が true の行があります（env の中も含む）。" >&2
      status=1
    elif ! grep -qE "^  \"$key\"[[:space:]]*:[[:space:]]*false" <<<"$code"; then
      echo "$wrangler のトップレベルに $key: false の行がありません。" >&2
      status=1
    fi
    # env.dev の中（インデント 6）にも false を書く。env の既定に頼らない
    if ! grep -qE "^      \"$key\"[[:space:]]*:[[:space:]]*false" <<<"$code"; then
      echo "$wrangler の env.dev に $key: false の行がありません。" >&2
      status=1
    fi
  done
  # deploy と deploy:dev の引数を固定する。--domain や --routes はホスト名を作る
  # constraint: runtime-images は R2 のバケットをバインドするので、wrangler にバケットを自動で作らせないフラグを付ける（バケットは Terraform の管轄）
  pkg="$(dirname "$file")/package.json"
  extra=""
  if [ "$wrangler" = apps/runtime-images/wrangler.jsonc ]; then
    extra=" --experimental-provision=false"
  fi
  if [ "$(jq -r '.scripts.deploy // ""' "$pkg")" != "wrangler deploy$extra" ] ||
    [ "$(jq -r '.scripts["deploy:dev"] // ""' "$pkg")" != "wrangler deploy --env dev$extra" ]; then
    echo "$(dirname "$wrangler")/package.json の deploy と deploy:dev は、wrangler deploy$extra と wrangler deploy --env dev$extra のままにする。" >&2
    status=1
  fi
done

if [ "$status" -eq 0 ]; then
  echo "サイトとプレイグラウンドと runtime-images と preview の Worker の workers.dev とバージョンごとの URL は閉じています"
fi
exit "$status"
