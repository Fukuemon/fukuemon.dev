# 記事に埋め込むページとトップレベルで開くページを同じ URL にする

## 決定

- 記事に埋め込むページとトップレベルで開くページは同じ URL にし、ページが `window.self !== window.top` で判定する。
- 埋め込みではページのヘッダを隠し、枠を開いただけでは Node の実行環境を起動しない。
- 埋め込みで狭い配置のときは上に切り替えの帯を置き、記事のバーと接続したときだけ枠の切り替えの帯を隠す。
- どのツールも、トップレベルで開ける URL を持つ。

## 理由（Why）

- HTML のエントリーポイントを 1 つに保て、記事の「別のタブで開く」のリンクを iframe の URL と同じにできる。
- 記事からの接続要求が届かないときも、枠のタブでペインを切り替えられる。

## 捨てた案とトレードオフ

- **不採用案:** `/code/embed/` のようにパスを分ける案は、HTML のエントリーポイントと cross-origin isolation のヘッダを返すパスが増えるので採らない。
- **不採用案:** `?embed=1` のようなクエリで分ける案は、トップレベルでそのクエリを開いたときの挙動を別に決めることになるので採らない。
- **受け入れた制約:** 埋め込みかどうかは `window.self !== window.top` で、枠のタブを隠すかどうかは記事からの接続要求で判定する。

## 見直す条件

- 埋め込みのページとトップレベルのページで、読み込む実行環境や配信するアセットを大きく変えることになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [code-screen-and-runtimes](code-screen-and-runtimes.md)
- [narrow-layout](narrow-layout.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [article-bar-controls-embed-frame](../../../docs/adr/article-bar-controls-embed-frame.md)
