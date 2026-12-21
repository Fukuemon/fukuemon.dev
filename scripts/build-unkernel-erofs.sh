#!/bin/sh
# Docker の中で pruned.erofs と nm-pb.erofs を作り、build-unkernel-images.mts へ渡す入力を出力先に置く。
#
# 使い方: sh scripts/build-unkernel-erofs.sh <alpine.erofs> <教材のディレクトリ> <出力先> <Alpine のリリース>
# 環境変数: IMAGE（既定 unkernel-erofs:latest）、VOLUME（既定 unkernel-rootfs）、PROBE_PATH（Vite の事前バンドルを起こす URL のパス）、KEEP（1 なら終了時にイメージとボリュームを残す）
# 出力先に pruned.erofs、nm-pb.erofs、apk-installed、node_modules ができる。
set -eu
[ "$#" -eq 4 ] || { echo "使い方: sh scripts/build-unkernel-erofs.sh <alpine.erofs> <教材のディレクトリ> <出力先> <Alpine のリリース>" >&2; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)
ALPINE=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
MATERIAL=$(cd "$2" && pwd)
mkdir -p "$3"
OUT=$(cd "$3" && pwd)
RELEASE=$4
IMAGE=${IMAGE:-unkernel-erofs:latest}
VOLUME=${VOLUME:-unkernel-rootfs}

cleanup() {
  [ "${KEEP:-0}" = 1 ] && return 0
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
  docker image rm "$IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -q -f "$HERE/unkernel-erofs/Dockerfile" -t "$IMAGE" "$HERE/unkernel-erofs" >/dev/null
docker volume create "$VOLUME" >/dev/null
docker run --rm -e ALPINE_RELEASE="$RELEASE" -v "$HERE/unkernel-erofs:/s:ro" -v "$ALPINE:/in/alpine.erofs:ro" -v "$OUT:/out" -v "$VOLUME:/store" "$IMAGE" sh /s/build-pruned.sh
docker run --rm -e PROBE_PATH="${PROBE_PATH:-/src/main.jsx}" -v "$HERE/unkernel-erofs:/s:ro" -v "$MATERIAL:/in/material:ro" -v "$OUT:/out" -v "$VOLUME:/store" "$IMAGE" sh /s/build-nm-pb.sh
