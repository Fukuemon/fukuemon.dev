#!/bin/sh
# コンテナの中で動かし、Alpine に nodejs と npm を足して削った OS の erofs（pruned.erofs）を作る。
# 入力: /in/alpine.erofs（unkernel のリリースの Alpine）。出力: /out/pruned.erofs、/out/apk-installed、/out/os-licenses/<パッケージ名>/（Alpine の -doc にあるライセンスの文書）。
# 構成は DesignDoc の「unkernel の実装」に従う: zstd,level=15、128 KiB クラスタ、fragments。
set -euo pipefail
ALPINE_RELEASE=${ALPINE_RELEASE:?}
ROOT=/store/rootfs
rm -rf "$ROOT"
mkdir -p "$ROOT" /out /tmp/tar
for d in $(dump.erofs --ls --path=/ /in/alpine.erofs | awk '$2==2 && $3!="." && $3!=".." {print $3}'); do
  fsck.erofs --extract="$ROOT/$d" --path="/$d" /in/alpine.erofs >/dev/null
done
printf 'https://dl-cdn.alpinelinux.org/alpine/v%s/main\nhttps://dl-cdn.alpinelinux.org/alpine/v%s/community\n' "$ALPINE_RELEASE" "$ALPINE_RELEASE" > "$ROOT/etc/apk/repositories"
apk --root "$ROOT" --repositories-file "$ROOT/etc/apk/repositories" --keys-dir "$ROOT/etc/apk/keys" --update-cache add nodejs npm
# ライセンス情報の入力は、削る前の apk のデータベースから取る
cp "$ROOT/lib/apk/db/installed" /out/apk-installed
# 実行に要らないものを削る。LICENSE は残す
rm -rf "$ROOT/usr/include" "$ROOT/usr/share/man" "$ROOT/usr/share/doc" "$ROOT/usr/share/info" "$ROOT/usr/lib/node_modules/corepack" "$ROOT/usr/bin/corepack" \
  "$ROOT/usr/share/apk" "$ROOT/var/cache/apk/"* "$ROOT/var/log/apk.log" "$ROOT/usr/lib/node_modules/npm/docs" "$ROOT/usr/lib/node_modules/npm/man" "$ROOT/usr/lib/node_modules/npm/bin/node-gyp-bin"
find "$ROOT/usr/lib/node_modules/npm" -type f \( -name '*.md' -o -name '*.markdown' -o -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) ! -iname 'LICENSE*' -delete
find "$ROOT/usr/lib/node_modules/npm" -type d \( -name test -o -name tests -o -name __tests__ -o -name docs -o -name man \) -prune -exec rm -rf {} +
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$ROOT" -cf /tmp/tar/pruned.tar .
mkfs.erofs --tar=f -L kwroot -T0 -U 8c9f4a52-3b1e-4d6a-9a47-1f0c5e7d2a01 -zzstd,level=15 -C131072 -Efragments /out/pruned.erofs /tmp/tar/pruned.tar >/dev/null
# NOTICE.md に載せるライセンスの文書を、同じ版の -doc から取る。erofs を作った後なので、pruned.erofs の中身は変わらない。
# パッケージ名の -doc と origin の -doc を順に試す。版が一致する -doc がないパッケージは、何も置かない
rm -rf /out/os-licenses /tmp/doc
mkdir -p /out/os-licenses /tmp/doc
awk -F: '$1=="P"{p=$2} $1=="V"{v=$2} $1=="o"{o=$2} /^$/{if(p!="") print p, v, o; p=""; o=""}' /out/apk-installed |
while read -r name version origin; do
  for doc in "$name-doc" "$origin-doc"; do
    rm -rf /tmp/doc/*
    apk --root "$ROOT" --repositories-file "$ROOT/etc/apk/repositories" --keys-dir "$ROOT/etc/apk/keys" --update-cache fetch -o /tmp/doc "$doc=$version" >/dev/null 2>&1 || continue
    mkdir -p /tmp/doc/x
    tar -xzf /tmp/doc/*.apk -C /tmp/doc/x 2>/dev/null
    [ -d /tmp/doc/x/usr/share/licenses ] || continue
    mkdir -p "/out/os-licenses/$name"
    find /tmp/doc/x/usr/share/licenses -type f -exec cp {} "/out/os-licenses/$name/" \;
    break
  done
done
