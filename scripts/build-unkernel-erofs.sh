#!/bin/sh
# Docker の中で pruned.erofs と nm-pb.erofs を作り、build-unkernel-images.mts へ渡す入力を出力先に置く。
#
# 使い方: sh scripts/build-unkernel-erofs.sh <alpine.erofs> <教材のディレクトリ> <出力先> <Alpine のリリース>
# 環境変数: IMAGE（既定 unkernel-erofs:latest）、VOLUME（既定 unkernel-rootfs-<PID>）、DOCKER_PLATFORM（既定 linux/arm64。unkernel のゲストは aarch64 固定）、PROBE_PATH（Vite の事前バンドルを起こす URL のパス）、KEEP（1 なら終了時にイメージとボリュームを残す）
# 出力先に pruned.erofs、nm-pb.erofs、apk-installed、os-licenses、node_modules、package-lock.json ができる。os-licenses は build-unkernel-images.mts の --os-licenses-dir に渡す。package-lock.json と node_modules は焼いたときのもので、build-unkernel-images.mts へそのまま渡す。
# PRUNED_DIR を渡すと、pruned.erofs を作らず、そのディレクトリの pruned.erofs と apk-installed を出力先へ写して使う。<alpine.erofs> は読まないので - を渡せる。
# 教材の間で os-id をそろえるときに使う。
set -eu
[ "$#" -eq 4 ] || { echo "使い方: sh scripts/build-unkernel-erofs.sh <alpine.erofs> <教材のディレクトリ> <出力先> <Alpine のリリース>" >&2; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)
ALPINE=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
MATERIAL=$(cd "$2" && pwd)
mkdir -p "$3"
OUT=$(cd "$3" && pwd)
RELEASE=$4
IMAGE=${IMAGE:-unkernel-erofs:latest}
VOLUME=${VOLUME:-unkernel-rootfs-$$}
PLATFORM=${DOCKER_PLATFORM:-linux/arm64}
PRUNED_DIR=${PRUNED_DIR:-}

cleanup() {
  [ "${KEEP:-0}" = 1 ] && return 0
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
  docker image rm "$IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -q --platform "$PLATFORM" -f "$HERE/unkernel-erofs/Dockerfile" -t "$IMAGE" "$HERE/unkernel-erofs" >/dev/null
docker volume create "$VOLUME" >/dev/null
if [ -n "$PRUNED_DIR" ]; then
  cp "$PRUNED_DIR/pruned.erofs" "$PRUNED_DIR/apk-installed" "$OUT/"
  if [ -d "$PRUNED_DIR/os-licenses" ]; then
    rm -rf "$OUT/os-licenses"
    cp -R "$PRUNED_DIR/os-licenses" "$OUT/os-licenses"
  fi
else
  docker run --rm --platform "$PLATFORM" -e ALPINE_RELEASE="$RELEASE" -v "$HERE/unkernel-erofs:/s:ro" -v "$ALPINE:/in/alpine.erofs:ro" -v "$OUT:/out" -v "$VOLUME:/store" "$IMAGE" sh /s/build-pruned.sh
fi
docker run --rm --platform "$PLATFORM" -e PROBE_PATH="${PROBE_PATH:-/src/main.jsx}" -v "$HERE/unkernel-erofs:/s:ro" -v "$MATERIAL:/in/material:ro" -v "$OUT:/out" -v "$VOLUME:/store" "$IMAGE" sh /s/build-nm-pb.sh
