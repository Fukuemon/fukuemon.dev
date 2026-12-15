# 読者の identity を前提とする機能を作らず、バックエンドを持たない

## 決定

- サイトは匿名の訪問者向けにし、アカウント、認証、Bookmark、Highlight、Annotation を作らない。
- Worker は静的アセットの配信だけを行い、訪問者の状態はブラウザの中にだけ置く。
- 例外は、シェルのペインの外への HTTP を通す Worker だけにし、この Worker も訪問者の状態を持たない。

## 理由（Why）

- 運営者 1 名で、サーバーの永続的な状態とその保守を持たない。
- 訪問者には個人のサイト 1 つのためにアカウントを作る動機がなく、Bookmark と履歴はブラウザが既に持っている。

## 捨てた案とトレードオフ

- **不採用案:** 進捗と注釈を持つ学習の場を目指す案は、使われない機能のために認証と DB の運用を払うことになるので採らない。
- **不採用案:** Bookmark を `localStorage` で作る案は、ブラウザのブックマークと機能が重なり、端末もまたげないので採らない。
- **不採用案:** バックエンドを先に用意しておく案は、足す機能が 1 つも決まっていないので採らない。
- **受け入れた制約:** 訪問者がブラウザに保存した状態は、端末をまたげない。

## 見直す条件

- 問い合わせのフォームの送信の受け口が要るようになったとき。
- ビルドのときに作る静的な索引では足りない検索が要ると分かったとき。

## 関連

- [fukuemon.dev PRD](../PRD.md)
- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
- [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md)
