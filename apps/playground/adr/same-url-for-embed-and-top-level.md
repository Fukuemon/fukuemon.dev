# 記事に埋め込むページとトップレベルで開くページを同じ URL にする

## 決定

- 記事に埋め込むページとトップレベルで開くページは同じ URL にし、ページが `window.self !== window.top` で判定する。
- 埋め込みのときはページのヘッダを出さず、狭い配置の帯を枠の上に置くことだけを変える。
- どのツールも、トップレベルで開ける URL を持つ。

## 理由（Why）

- HTML のエントリーポイントを 1 つに保て、記事の「別のタブで開く」のリンクを iframe の URL と同じにできる。
- ペインの並べ方を iframe 内の幅と高さで決めるため、埋め込みとトップレベルで表示の規則をそろえられる。

## 捨てた案とトレードオフ

- **不採用案:** `/code/embed/` のようにパスを分ける案は、HTML のエントリーポイントと cross-origin isolation のヘッダを返すパスが増えるので採らない。
- **不採用案:** `?embed=1` のようなクエリで分ける案は、トップレベルでそのクエリを開いたときの挙動を別に決めることになるので採らない。
- **受け入れた制約:** ページのヘッダの有無と狭い配置の帯の位置を、画面の中で `window.self !== window.top` により分岐する。

## 見直す条件

- 埋め込みのページとトップレベルのページで、読み込む実行環境や配信するアセットを大きく変えることになったとき。

## 関連

- [プレイグラウンド](../DesignDoc.md)
- [code-screen-and-runtimes](code-screen-and-runtimes.md)
- [narrow-layout](narrow-layout.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
