#!/bin/sh
# コンテナの中で動かし、教材の node_modules の erofs（nm-pb.erofs）を作る。Vite を持つ教材は、事前バンドル（node_modules/.vite）を足す。
# 入力: /in/material（package.json、package-lock.json、設定、ソース）。nodejs と npm はコンテナの apk で入れる。出力: /out/nm-pb.erofs、/out/node_modules、/out/package-lock.json。
# 事前バンドルが使い回される前提は、root が /work であり、設定と package-lock.json が焼いたときと同じことである。
# NODE_COMPILE_CACHE は含めない。
set -euo pipefail
PROBE_PATH=${PROBE_PATH:-/src/main.jsx}
PORT=${PORT:-5173}
rm -rf /work
mkdir -p /work /out /tmp/tar
cp -R /in/material/. /work/
cd /work
apk add --no-cache nodejs npm >/dev/null
# constraint: 依存が 0 件の教材でも、node_modules があるときだけ npm ci が記録の .package-lock.json を作る
mkdir -p node_modules
npm ci --ignore-scripts --no-audit --no-fund 2>&1 | tail -n 3
if [ -f node_modules/vite/bin/vite.js ]; then
  rm -rf node_modules/.vite
  node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort >/tmp/vite-bake.log 2>&1 &
  VPID=$!
  ready=0
  for _ in $(seq 1 60); do
    if wget -qO- "http://127.0.0.1:$PORT$PROBE_PATH" >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || { cat /tmp/vite-bake.log; echo "Vite が応答しない" >&2; exit 1; }
  sleep 2
  kill "$VPID" 2>/dev/null || true; wait "$VPID" 2>/dev/null || true
  [ -f node_modules/.vite/deps/_metadata.json ] || { echo "事前バンドルができていない" >&2; exit 1; }
  # 同じ設定で 2 回目に起動し、事前バンドルを使い回すことを確かめる（DEBUG のログの `Hash is consistent. Skipping.`）
  DEBUG=vite:deps node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort >/tmp/vite-reuse.log 2>&1 &
  VPID=$!
  for _ in $(seq 1 60); do
    wget -qO- "http://127.0.0.1:$PORT$PROBE_PATH" >/dev/null 2>&1 && break
    sleep 1
  done
  sleep 2
  kill "$VPID" 2>/dev/null || true; wait "$VPID" 2>/dev/null || true
  grep -q 'Hash is consistent. Skipping.' /tmp/vite-reuse.log || { cat /tmp/vite-reuse.log; echo "事前バンドルが使い回されない" >&2; exit 1; }
fi
# constraint: ゲストの標準の user（uid 1000）が npm install で書き換えるので、持ち主を uid 1000 にする
tar --sort=name --mtime=@0 --owner=1000 --group=1000 --numeric-owner -C /work/node_modules -cf /tmp/tar/nm.tar .
mkfs.erofs --tar=f -L kwnm -T0 -U 5d2b7e18-6a0c-4f93-b1d4-90e3a8c6f712 -zzstd,level=15 -C131072 -Efragments /out/nm-pb.erofs /tmp/tar/nm.tar >/dev/null
rm -rf /out/node_modules
cp -R /work/node_modules /out/node_modules
cp /in/material/package-lock.json /out/package-lock.json
