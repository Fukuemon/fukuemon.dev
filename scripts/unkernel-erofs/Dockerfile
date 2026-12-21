# 未パッチの mkfs.erofs（erofs-utils 1.9.1、zstd 有効）と apk を持つイメージ。build-pruned.sh を動かす。
FROM alpine:3.24
RUN apk add --no-cache build-base autoconf automake libtool pkgconf util-linux-dev lz4-dev zstd-dev zlib-dev xz-dev curl tar \
 && curl -fsSL https://github.com/erofs/erofs-utils/archive/refs/tags/v1.9.1.tar.gz | tar xz -C /tmp \
 && cd /tmp/erofs-utils-1.9.1 && ./autogen.sh && ./configure --with-zstd --with-lz4 --enable-multithreading --disable-fuse >/dev/null && make -j4 >/dev/null && make install >/dev/null \
 && rm -rf /tmp/erofs-utils-1.9.1
