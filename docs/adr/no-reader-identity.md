# 読者の identity を前提とする機能を作らず、バックエンドを持たない

## 決定

- サイトは匿名の訪問者向けにし、訪問者のアカウント、認証、Bookmark、Highlight、Annotation を作らない。
  - 運営者専用の執筆アプリの認証は別に扱う。
- 訪問者の状態はブラウザ内にだけ置き、Worker は静的アセットの配信を基本とする。
- 静的アセットの配信以外の処理を許可する Worker は次に限り、いずれも訪問者の状態を持たない。
  - `runtime-images.fukuemon.dev`: イメージの配信と、許可したホストへの HTTP 取得を認める。
  - `preview.fukuemon.dev`: Node のプレビューの中継ページとスクリプトを配信する。
  - `admin.fukuemon.dev`（`dev` 環境は `dev-admin.fukuemon.dev`）: 運営者の認証の検証と、GitHub への記事と下書きの読み書きを行う。

## 理由（Why）

- 運営者が 1 名のため、サーバーのデータベースや永続的な状態とその保守を持たない。
  - 記事の下書きは非公開の GitHub リポジトリに置く。
- 訪問者には個人のサイト 1 つのためにアカウントを作る動機がなく、Bookmark と履歴はブラウザが既に持っている。

## 捨てた案とトレードオフ

- **不採用案**: 進捗と注釈を持つ学習の場を目指す案は、使われない機能のために認証と DB を運用することになるため採用しない。
- **不採用案**: Bookmark を `localStorage` で作る案は、ブラウザのブックマークと機能が重なり、端末もまたげないため採用しない。
- **不採用案**: バックエンドを先に用意しておく案は、追加する機能が 1 つも決まっていないため採用しない。
- **受け入れた制約**: 訪問者がブラウザに保存した状態は、端末をまたげない。

## 見直す条件

- 問い合わせフォームの送信先が必要になったとき。
- ビルド時に作る静的な索引では足りない検索が必要と分かったとき。

## 関連

- [fukuemon.dev PRD](../PRD.md)
- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [shell-pane-with-unkernel](shell-pane-with-unkernel.md)
- [packages/node-runtime の preview-on-sibling-origin](../../packages/node-runtime/adr/preview-on-sibling-origin.md)
- [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md)
- [admin-app-auth-and-permissions](admin-app-auth-and-permissions.md)
- [drafts-in-private-repo](drafts-in-private-repo.md)
