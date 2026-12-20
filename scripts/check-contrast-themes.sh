#!/usr/bin/env bash
# packages/ui のセマンティックトークンのコントラストを、ライト、OS の設定のダーク、Storybook のダークの 3 つの条件で確かめる。
# 手書きのトークン（--fd-color-…）と、JSON から作ったトークン（--app-color-…）の 2 系統を同じ条件で読む。
# ダークの値は semantic-dark.css と app-dark.css の 2 つのブロックにあり、check-contrast.mts は --root で渡したブロックだけを画面に効く値として読む。
set -euo pipefail
tokens=./packages/ui/src/tokens
dark_sources=("$tokens/primitive.css" "$tokens/semantic.css" "$tokens/semantic-dark.css")
app_sources=("$tokens/app.gen.css")
app_dark_sources=("$tokens/app.gen.css" "$tokens/app-dark.css")
media_dark='@media (prefers-color-scheme: dark) :root:not([data-theme="light"])'

node scripts/check-contrast.mts
node scripts/check-contrast.mts --root "$media_dark" "${dark_sources[@]}"
node scripts/check-contrast.mts --root '[data-theme="dark"]' "${dark_sources[@]}"

# build-tokens-css.mts は :root 以外のブロックを作らないので、app-dark.css が --app-dark-… の全てを --app-… に割り当てているかを先に見る
dark_names=$(grep -oE '^[[:space:]]*--app-dark-[a-z0-9-]+' "$tokens/app.gen.css" | sed -E 's/^[[:space:]]*--app-dark-//' | sort -u)
mapped_names=$(grep -oE '^[[:space:]]*--app-[a-z0-9-]+: var\(--app-dark-' "$tokens/app-dark.css" | sed -E 's/^[[:space:]]*--app-//; s/: var\(--app-dark-$//' | sort -u)
if [ "$dark_names" != "$mapped_names" ]; then
  echo "app-dark.css の割り当てが app-dark.tokens.json と食い違う" >&2
  diff <(echo "$dark_names") <(echo "$mapped_names") >&2 || true
  exit 1
fi

node scripts/check-contrast.mts --prefix --app-color- "${app_sources[@]}"
node scripts/check-contrast.mts --prefix --app-color- --root "$media_dark" "${app_dark_sources[@]}"
node scripts/check-contrast.mts --prefix --app-color- --root '[data-theme="dark"]' "${app_dark_sources[@]}"
