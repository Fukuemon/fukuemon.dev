# 未パッチの mkfs.erofs（erofs-utils 1.9.1、zstd 有効）と apk、GNU tar を持つイメージ。build-pruned.sh と build-nm-pb.sh を動かす。
# ベースイメージはダイジェストで固定し、erofs-utils のソースは SHA-256 を確かめてから展開する。
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
RUN apk add --no-cache build-base autoconf automake libtool pkgconf util-linux-dev lz4-dev zstd-dev zlib-dev xz-dev curl tar \
 && curl -fsSL -o /tmp/erofs-utils.tar.gz https://github.com/erofs/erofs-utils/archive/refs/tags/v1.9.1.tar.gz \
 && echo "a9ef5ab67c4b8d2d3e9ed71f39cd008bda653142a720d8a395a36f1110d0c432  /tmp/erofs-utils.tar.gz" | sha256sum -c - \
 && tar xzf /tmp/erofs-utils.tar.gz -C /tmp \
 && cd /tmp/erofs-utils-1.9.1 && ./autogen.sh && ./configure --with-zstd --with-lz4 --enable-multithreading --disable-fuse >/dev/null && make -j4 >/dev/null && make install >/dev/null \
 && rm -rf /tmp/erofs-utils-1.9.1 /tmp/erofs-utils.tar.gz
