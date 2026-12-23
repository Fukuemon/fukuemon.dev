#!/bin/sh
# コンテナの中で動かし、Alpine に nodejs と npm を足して削った OS の erofs（pruned.erofs）を作る。
# 入力: /in/alpine.erofs（unkernel のリリースの Alpine）。出力: /out/pruned.erofs、/out/apk-installed、/out/os-licenses/<パッケージ名>/（Alpine の -doc と icu-dev にあるライセンスの文書）。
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
# NOTICE.md に載せるライセンスの文書を、同じ版のパッケージから取る。erofs を作った後なので、pruned.erofs の中身は変わらない。
# パッケージ名の -doc と origin の -doc を順に試す。ICU の -doc は移転先の案内だけなので、origin が icu の部品は icu-dev の LICENSE を取る。
# 版が一致する取得元がないパッケージは、何も置かない。
apkq() { apk --root "$ROOT" --repositories-file "$ROOT/etc/apk/repositories" --keys-dir "$ROOT/etc/apk/keys" "$@"; }
rm -rf /out/os-licenses /tmp/doc
mkdir -p /out/os-licenses /tmp/doc
# constraint: apk list は索引がないと 0 件を返して成功するので、先に apk update の成功を確かめる
apkq update >&2 || { echo "apk の索引を取得できない" >&2; exit 1; }
: > /tmp/doc/found
: > /tmp/doc/missing
awk -F: '$1=="P"{p=$2} $1=="V"{v=$2} $1=="o"{o=$2} /^$/{if(p!="") print p, v, o; p=""; o=""}' /out/apk-installed |
while read -r name version origin; do
  if [ "$origin" = icu ]; then sources=icu-dev; else sources="$name-doc $origin-doc"; fi
  for source in $sources; do
    available=$(apkq list --available "$source") || { echo "$name: $source の有無を調べられない" >&2; exit 1; }
    printf '%s\n' "$available" | grep -q "^$source-$version " || continue
    rm -rf /tmp/doc/apk /tmp/doc/x
    mkdir -p /tmp/doc/apk /tmp/doc/x
    # constraint: apk fetch は 名前=版 の指定を受け付けないので、名前で取得してからファイル名で版を確かめる
    apkq fetch -o /tmp/doc/apk "$source" >&2 || { echo "$name: $source=$version を取得できない" >&2; exit 1; }
    apk_file="/tmp/doc/apk/$source-$version.apk"
    [ -f "$apk_file" ] || { echo "$name: $source の取得した版が $version でない" >&2; exit 1; }
    tar -xzf "$apk_file" -C /tmp/doc/x 2>/tmp/doc/tar.log || { cat /tmp/doc/tar.log >&2; echo "$name: $source=$version を展開できない" >&2; exit 1; }
    if [ "$origin" = icu ]; then set -- /tmp/doc/x/usr/share/icu/*/LICENSE; else set -- /tmp/doc/x/usr/share/licenses; fi
    [ -e "$1" ] || continue
    mkdir -p "/out/os-licenses/$name"
    find "$@" -type f -exec cp {} "/out/os-licenses/$name/" \;
    break
  done
  if [ -d "/out/os-licenses/$name" ]; then echo "$name" >> /tmp/doc/found; else echo "$name" >> /tmp/doc/missing; fi
done
echo "ライセンスの文書を取れたパッケージ: $(tr '\n' ' ' < /tmp/doc/found)" >&2
echo "ライセンスの文書を取れなかったパッケージ: $(tr '\n' ' ' < /tmp/doc/missing)" >&2
