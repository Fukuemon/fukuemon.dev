# ADR-0025: 本文をシステムフォントで描き、Web フォントを記事の題と見出しの明朝と等幅だけにする

本文の和文と欧文はシステムフォントで描き、Web フォントは記事の題と見出しの明朝（Zen Old Mincho）と、コードの等幅だけにする。  
本文の Web フォントの取得をなくすと、トップの Performance が simulate の中央値で 90 に届いたためである。  
Web フォントは可変の書体を使わずに Fontsource で self-host し、COEP の下でも第三者のヘッダに左右されないよう外部の CDN から読まない。

## Considered Options

- 本文に Noto Sans JP の分割を配信する: Performance が 75、LCP が 5.71 秒で、要求に届かないので、やめた。
- 欧文に STIX Two Text を足す: 本文で Web フォントを取得することになるので、やめた。
