#!/usr/bin/env bash
# Worker 名は wrangler.jsonc と Terraform の双方が持つ。
# 食い違うと cloudflare_workers_custom_domain が存在しない Worker を指し、custom domain の紐付けが切れる。
# prod はトップレベルの name、dev は env.dev の name と照合する (docs/adr/two-environments-dev-and-prod.md)。
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
VARS="$ROOT/infra/cloudflare/vars.tf"

# 引数: wrangler.jsonc の repo root からのパス、環境（prod か dev）、vars.tf の変数名
check() {
  local wrangler="$ROOT/$1" env="$2" var="$3" names w t
  # コメントの行を除く。トップレベルの name が 1 つ目、env.dev の name が 2 つ目に出る
  names=$(grep -vE '^[[:space:]]*//' "$wrangler" | grep -oE '"name"[[:space:]]*:[[:space:]]*"[^"]+"' | sed 's/.*"\([^"]*\)"$/\1/')
  if [ "$(printf '%s\n' "$names" | grep -c .)" -ne 2 ]; then
    echo "$1 の name は、トップレベルと env.dev の 2 つだけにする" >&2
    return 1
  fi
  if [ "$env" = prod ]; then
    w=$(printf '%s\n' "$names" | sed -n 1p)
  else
    w=$(printf '%s\n' "$names" | sed -n 2p)
  fi
  t=$(awk "/variable \"$var\"/,/^}/" "$VARS" | grep 'default' | sed 's/.*"\([^"]*\)".*/\1/')

  if [ -z "$w" ] || [ -z "$t" ]; then
    echo "Worker 名を読み取れませんでした ($1 の $env='$w' vars.tf の $var='$t')" >&2
    return 1
  fi

  if [ "$w" != "$t" ]; then
    echo "Worker 名が食い違っています。" >&2
    echo "  $1 の $env: $w" >&2
    echo "  infra/cloudflare/vars.tf の $var: $t" >&2
    return 1
  fi

  echo "Worker 名は一致しています ($env: $w)"
}

status=0
check apps/web/wrangler.jsonc prod worker_name || status=1
check apps/web/wrangler.jsonc dev dev_worker_name || status=1
check apps/playground/wrangler.jsonc prod playground_worker_name || status=1
check apps/playground/wrangler.jsonc dev dev_playground_worker_name || status=1
check apps/docs-site/wrangler.jsonc prod docs_worker_name || status=1
check apps/docs-site/wrangler.jsonc dev dev_docs_worker_name || status=1
exit "$status"
