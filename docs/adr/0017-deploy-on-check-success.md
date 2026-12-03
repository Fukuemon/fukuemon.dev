# ADR-0017: 本番の Worker を develop の check の成功で deploy し、プレビューの Worker を置かない

全ての Worker を、`develop` への push で check の workflow が通ったときに deploy し、プレビューの Worker を置かない。  
どの Worker も `workers_dev` と `preview_urls` を閉じ、custom domain だけで公開する。  
Worker を減らし、全ての Worker の deploy の契機と公開する URL をそろえるためである。

## Considered Options

- 切り替えまでプレビューの Worker を置き、本番の deploy を手で起動したときだけにする: 切り替えの後も Worker と workflow を保つことになり、プレビューの URL を知る人は誰でも開けるので、やめた。
