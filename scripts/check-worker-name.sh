#!/usr/bin/env bash
# Worker 名は wrangler.jsonc と Terraform の双方が持つ。
# 食い違うと cloudflare_workers_custom_domain が存在しない Worker を指し、custom domain の紐付けが切れる。
# prod はトップレベルの name、dev は env.dev の name と照合する (docs/adr/two-environments-dev-and-prod.md)。
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
VARS="$ROOT/infra/cloudflare/vars.tf"

all_names=()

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

  if [ "$env" = dev ]; then
    local prod_w
    prod_w=$(printf '%s\n' "$names" | sed -n 1p)
    if [ "$w" = "$prod_w" ]; then
      echo "dev の Worker 名が prod と同じです ($1: $w)" >&2
      return 1
    fi
    if [[ "$w" != *-dev ]]; then
      echo "dev の Worker 名は -dev で終わる必要があります ($1: $w)" >&2
      return 1
    fi
  fi

  all_names+=("$w")
  echo "Worker 名は一致しています ($env: $w)"
}

# R2 のバケット名は wrangler.jsonc の bucket_name と infra/bootstrap/vars.tf の default が持つ。
# vars.tf の default を正とする。食い違うと Worker が存在しないバケットか別のバケットを指す。
# 引数: wrangler.jsonc の repo root からのパス、prod 用の変数名、dev 用の変数名
check_bucket() {
  local wrangler="$ROOT/$1" names prod_w dev_w prod_t dev_t
  local bootstrap_vars="$ROOT/infra/bootstrap/vars.tf"
  names=$(grep -vE '^[[:space:]]*//' "$wrangler" | grep -oE '"bucket_name"[[:space:]]*:[[:space:]]*"[^"]+"' | sed 's/.*"\([^"]*\)"$/\1/')
  if [ "$(printf '%s\n' "$names" | grep -c .)" -ne 2 ]; then
    echo "$1 の bucket_name は、トップレベルと env.dev の 2 つだけにする" >&2
    return 1
  fi
  prod_w=$(printf '%s\n' "$names" | sed -n 1p)
  dev_w=$(printf '%s\n' "$names" | sed -n 2p)
  prod_t=$(awk "/variable \"$2\"/,/^}/" "$bootstrap_vars" | grep 'default' | sed 's/.*"\([^"]*\)".*/\1/')
  dev_t=$(awk "/variable \"$3\"/,/^}/" "$bootstrap_vars" | grep 'default' | sed 's/.*"\([^"]*\)".*/\1/')

  if [ -z "$prod_t" ] || [ -z "$dev_t" ]; then
    echo "バケット名を読み取れませんでした (infra/bootstrap/vars.tf の $2='$prod_t' $3='$dev_t')" >&2
    return 1
  fi
  if [ "$prod_w" != "$prod_t" ] || [ "$dev_w" != "$dev_t" ]; then
    echo "バケット名が食い違っています。" >&2
    echo "  $1 の prod: $prod_w / dev: $dev_w" >&2
    echo "  infra/bootstrap/vars.tf の $2: $prod_t / $3: $dev_t" >&2
    return 1
  fi
  if [ "$dev_w" = "$prod_w" ]; then
    echo "dev のバケット名が prod と同じです ($1: $dev_w)" >&2
    return 1
  fi
  if [[ "$dev_w" != *-dev ]]; then
    echo "dev のバケット名は -dev で終わる必要があります ($1: $dev_w)" >&2
    return 1
  fi
  echo "バケット名は一致しています (prod: $prod_w, dev: $dev_w)"
}

status=0
check_bucket apps/runtime-images/wrangler.jsonc runtime_images_bucket_name dev_runtime_images_bucket_name || status=1
check apps/web/wrangler.jsonc prod worker_name || status=1
check apps/web/wrangler.jsonc dev dev_worker_name || status=1
check apps/playground/wrangler.jsonc prod playground_worker_name || status=1
check apps/playground/wrangler.jsonc dev dev_playground_worker_name || status=1
check apps/docs-site/wrangler.jsonc prod docs_worker_name || status=1
check apps/docs-site/wrangler.jsonc dev dev_docs_worker_name || status=1
check apps/runtime-images/wrangler.jsonc prod runtime_images_worker_name || status=1
check apps/runtime-images/wrangler.jsonc dev dev_runtime_images_worker_name || status=1
check apps/preview/wrangler.jsonc prod preview_worker_name || status=1
check apps/preview/wrangler.jsonc dev dev_preview_worker_name || status=1

if [ "$status" -eq 0 ] && [ "$(printf '%s\n' "${all_names[@]}" | sort -u | wc -l | tr -d ' ')" -ne "${#all_names[@]}" ]; then
  echo "Worker 名に重複があります: ${all_names[*]}" >&2
  status=1
fi
exit "$status"
