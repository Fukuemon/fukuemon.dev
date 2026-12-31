---
type: feature-design
title: 執筆アプリ（apps/admin）
description: 運営者がブラウザで記事の下書きを編集し公開するアプリの目的、範囲、画面と API の構成、リクエストの検証、CSP、鍵が漏れたときの影響と停止手順
status: draft
---

# 執筆アプリ（apps/admin）

## Purpose

執筆アプリは、運営者（1 名）がスマートフォンと PC のブラウザから記事の下書きを作成、編集、公開するアプリである。  
本番は `admin.fukuemon.dev`、`dev` 環境は `dev-admin.fukuemon.dev` の独立した Worker として、実装時に構築し配信する。  
全体の構成は [全体の Design Doc](../../docs/design/DesignDoc.md#components) に、目的と要求は [PRD](../../docs/PRD.md) にある。

- ルートの ADR: [執筆アプリを admin.fukuemon.dev に置き、Cloudflare Access と Worker の認証のもと GitHub App で専用ブランチの記事と画像だけを書く](../../docs/adr/admin-app-auth-and-permissions.md)
- ルートの ADR: [記事の下書きを非公開のリポジトリ fukuemon.dev-drafts に contentId ごとのディレクトリで置き、公開後に削除する](../../docs/adr/drafts-in-private-repo.md)
- ルートの ADR: [読者の identity を前提とする機能を作らず、バックエンドを持たない](../../docs/adr/no-reader-identity.md)

## Scope

持つものは次のとおり。

- 記事と下書きの一覧、執筆画面、競合時の選択画面の構成
- 認証の検証と GitHub REST API の呼び出しを担う Worker の API
- リクエストの検証（Access の JWT、`Sec-Fetch-Site`、`Origin`、`Content-Type`、許可するファイルと操作、競合の検出）
- レスポンスヘッダと CSP の方針
- 鍵やセッションが漏れたときの影響範囲と停止手順

持たないものは次のとおり。

- 公開記事のビルドと配信。[サイト（apps/web）の Design Doc](../web/DesignDoc.md) が持つ。
- 記事とシリーズの schema と不変条件。[Content Model の Design Doc](../../packages/content-model/DesignDoc.md) が持つ。
- Cloudflare の zone、custom domain、Access のアプリケーションとポリシーの Terraform 定義。[基盤の Design Doc](../../infra/DesignDoc.md) が持つ。
- 公開リポジトリ側の `article-gate` ワークフローと、ブランチ保護およびルールセットの設定。
- 訪問者向けの認証、図とスライドの編集、教材のコードの編集、記事の削除と改名、予約公開。

## Structure and Flow

執筆アプリは未実装である。  
次の図は、運営者のブラウザから Cloudflare Access と Worker を経て、下書きリポジトリと公開リポジトリへ到達する構成を示す。  
運営者のリクエストは Cloudflare Access で認証された後に Worker へ届く。  
Worker は静的アセットを返すとともに、検証を通過した API リクエストだけを GitHub App のトークンで GitHub API へ中継する。

```mermaid
flowchart TD
    author["運営者 (Browser)"] --> access["Cloudflare Access"]
    access --> worker["Worker: admin.fukuemon.dev<br/>(dev: dev-admin.fukuemon.dev)"]
    worker --> ui["静的アセット<br/>一覧・執筆・競合選択の画面"]
    worker --> api["Worker API<br/>認証検証・パス検証・GitHub 中継"]
    api -->|"GitHub App インストールトークン"| gh["GitHub REST API"]
    gh --> drafts["非公開リポジトリ<br/>fukuemon.dev-drafts<br/>(dev: 試験用リポジトリ)"]
    gh --> pub["公開リポジトリ<br/>fukuemon.dev<br/>(prod のみ)"]
```

### 画面

画面は未実装である。  
執筆アプリは次の画面と状態を持つ。

- 記事の一覧: 公開済みの記事と書きかけの下書きを並べて開ける。
- 執筆画面: 本文の編集、簡単なプレビュー、教材の選択、画像の圧縮と撮影場所情報の削除を伴う追加、公開操作、検査と配信の進捗表示、文章チェックの指摘表示を行う。
- 競合の選択画面: 別の端末で先に保存された内容と編集中の内容を並べて表示し、運営者に残す内容を選択させる。
- 端末内の一時退避: セッションの有効期限（24 時間）が切れて再ログインが必要になっても、書きかけの本文が消えないようにブラウザ内に保持する。

### 本文の読み込みと保存

本文の読み込みと保存は未実装である。  
執筆画面の本文の入力には CodeMirror 6 を使い、Markdown の記号を表示したまま編集する。

- ADR: [書く画面の本文の編集に CodeMirror 6 を使い、Markdown の記号を表示し、CSP の style-src に応答ごとの nonce を足す](adr/editor-with-codemirror.md)

本文を文字列のまま扱うため、記事の原本である Markdown を意図せず書き換えない。  
既存の記事 6 本を開いて何も書かずに Markdown に戻し、末尾の改行をそろえて整形前の形で比べた結果、差分は 0 本になる。  
未知のフェンス記法や HTML コメントなどの記法も、入力した文字列のまま残る。

次の図は、既存の下書きを開いて編集する場合に、ブラウザが執筆画面と下書きの本文を読み込み、CodeMirror 6 で編集した文字列を Worker 経由で保存するまでの流れを示す。  
Worker は画面のレスポンスごとに CSP の `style-src` へ nonce を付けて返し、ブラウザはその nonce を CodeMirror 6 の `EditorView.cspNonce` に渡して初期化する。  
レスポンスごとの nonce を Worker から配布する手順は未確認である。  
続けてブラウザが下書きの Markdown 文字列とファイル SHA を取得して CodeMirror 6 に渡し、保存時は編集後の文字列を変換せず、取得時の下書きの SHA とともに Worker へ送る。

```mermaid
sequenceDiagram
    participant B as ブラウザ (CodeMirror 6)
    participant W as Worker
    participant G as GitHub API (下書き)
    B->>W: 執筆画面の取得
    activate W
    W-->>B: 画面 HTML とレスポンスごとの CSP nonce
    deactivate W
    B->>B: nonce を EditorView.cspNonce に渡して初期化
    B->>W: 下書きの取得
    activate W
    W->>G: 下書きの内容とファイル SHA を取得
    activate G
    G-->>W: 200 下書きの Markdown の文字列とファイル SHA
    deactivate G
    W-->>B: 200 下書きの Markdown の文字列とファイル SHA
    deactivate W
    B->>B: Markdown を文字列のまま表示し編集
    B->>W: 下書き保存 (Markdown の文字列、取得時の下書きの SHA)
    activate W
    W->>G: 下書きを更新 (取得時の下書きの SHA)
    activate G
    break 下書きの SHA 不一致で競合
        G-->>W: 409 Conflict
        W-->>B: 409 (競合の選択画面へ)
    end
    G-->>W: 200 新しい下書きの SHA
    deactivate G
    W-->>B: 200 保存完了
    deactivate W
```

保存時のリクエスト検証と競合後の処理、公開の流れは [API](#api) と [リクエストの確認](#リクエストの確認) に従う。

実機では iPhone で日本語入力に問題がないことだけを確認しており、iOS とブラウザのバージョン、長文の選択、キーボード上のボタン、Android は未確認である。

### API

API は未実装である。  
Worker はブラウザと同一 origin 上で API を提供し、GitHub App の秘密鍵から有効期限 1 時間のインストールトークンを発行して GitHub REST API を呼び出す。

- 出典: [Generating an installation access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)

API が担う操作は次のとおり。

- 公開済みの記事と下書きの一覧および本文の取得
- 下書きリポジトリの `drafts/<contentId>/` への本文、画像、公開先情報の保存（ファイル構成の例: `index.md`、`meta.json`、`images/`）
- 公開操作（アプリ専用ブランチの作成、公開先の記事 `.md` と SVG を除く画像の追加と更新、`main` 向け pull request の作成）
- 検査と配信の進捗の取得（対象のコミットの Checks から取得する）
  - 出典: [List check runs for a Git reference](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference)
- 公開後の下書き削除（公開リポジトリの `main` へマージされたことを確認した後、下書きが公開したバージョンと同じときだけ `drafts/<contentId>/` を削除し、公開を依頼した後に変わっていたときは残す）

次の図は、下書きの保存で競合が起きたときに処理を止めて競合の選択画面へ返し、競合がないときに保存して公開と進捗の取得へ進む流れを示す。  
ブラウザが取得時のファイル SHA を付けて保存リクエストを送り、Worker が検証後に GitHub API へ書き込む。  
pull request の作成後、ブラウザは別のリクエストで進捗を問い合わせ、Worker が対象のコミットの Checks を取得して返す。

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant W as Worker API
    participant D as GitHub API (下書き)
    participant P as GitHub API (公開)
    B->>W: 下書き保存 (本文、取得時の SHA)
    activate W
    W->>W: Access JWT、Sec-Fetch-Site、Origin、Content-Type を検証
    W->>D: ファイル更新 (取得時の SHA)
    activate D
    break SHA 不一致で競合
        D-->>W: 409 Conflict
        W-->>B: 409 (競合の選択画面へ)
    end
    D-->>W: 200 新しい SHA
    deactivate D
    W-->>B: 200 保存完了
    deactivate W
    B->>W: 公開リクエスト
    activate W
    W->>W: 認証、Sec-Fetch-Site、Origin、Content-Type、対象パスと拡張子を検証
    W->>P: 専用ブランチ作成と記事・画像の更新
    activate P
    W->>P: main 向け pull request を作成
    P-->>W: 201 pull request
    deactivate P
    W-->>B: 201 pull request
    deactivate W
    B->>W: 検査と配信の進み具合の取得
    activate W
    W->>W: Access JWT と Sec-Fetch-Site を検証
    W->>P: 対象のコミットの Checks を取得
    activate P
    P-->>W: 200 Checks の状態
    deactivate P
    W-->>B: 200 進み具合
    deactivate W
```

`dev` 環境の `dev-admin.fukuemon.dev` は試験用の非公開リポジトリだけにアクセスできる開発用の GitHub App を使い、公開操作は pull request を作る直前までで止める。  
公開リポジトリに書き込める鍵を `dev` 環境には入れない。

### リクエストの確認

リクエストの確認は未実装である。  
Worker はすべての API リクエストで次を検証し、条件を満たさないリクエストを拒否する。

- Cloudflare Access の検証: `Cf-Access-Jwt-Assertion` の署名、`iss`、`aud`、`exp`、`nbf`、運営者のメールアドレスを検証する。
  - 署名検証の公開鍵は Access の公開エンドポイントから取得し、6 週間ごとの鍵のローテーションに追従する。
  - 出典: [Validate JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- `Sec-Fetch-Site`、`Origin`、`Content-Type` の検証: `play.fukuemon.dev` を含む別 origin からの API リクエストを、読み取りも書き込みも拒否する。
  - すべての API リクエストで、`Sec-Fetch-Site` が `same-origin` であることを確認する。
  - 出典: [Sec-Fetch-Site header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site)
  - 書き込みリクエストでは、`Origin` が自 origin と完全に一致することと、`Content-Type` が `application/json` であることも確認する。
  - 画像も JSON に含めて送る。
  - ブラウザは同じ origin への GET に `Origin` を付けないため、読み取りは `Sec-Fetch-Site` で判定し、`Origin` が付いているときだけ一致を確認する。
  - 出典: [Origin header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin)
  - 許可する origin は本番の `https://admin.fukuemon.dev` と `dev` の `https://dev-admin.fukuemon.dev` である。
  - 画面（HTML と静的アセット）の表示は、この確認の対象に含めない。
- パスと操作の検証: 公開リポジトリへの変更が、記事の `.md` と SVG を除く画像の追加と更新だけであることを確認し、削除、改名、対象外パスへの変更を拒否する。
- 必須の検査との二重確認: 公開リポジトリの `main` でも、アプリ専用ブランチ（例: `article-app/`）で判別する規則で `article-gate` が同じ条件を検査する。
  - アプリ専用ブランチの規則は `article-gate` に後で追加する。

### レスポンスヘッダと CSP

レスポンスヘッダと CSP は未実装である。  
すべてのレスポンスに検索除外とブラウザ側の保護ヘッダを返す。

- `X-Robots-Tag: noindex`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Strict-Transport-Security` を返す。
- `Access-Control-Allow-Origin` は返さず、別 origin からの読み取りを許可しない。
- CSP は次の値を基本とする。

  ```text
  default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<応答ごとの値>'; img-src 'self' blob: data:;
  font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none';
  form-action 'none'; frame-ancestors 'none'
  ```

  - クリックジャッキングと任意のスクリプト実行を防ぎ、外部の配信元からスクリプトを読み込まない。
  - `style-src` には CodeMirror 6 が挿入する `<style>` を許可するためレスポンスごとの nonce を追加し、`unsafe-inline` で緩めない。
    - レスポンスごとの nonce を Worker から配布する手順は未確認である。
    - ADR: [書く画面の本文の編集に CodeMirror 6 を使い、Markdown の記号を表示し、CSP の style-src に応答ごとの nonce を足す](adr/editor-with-codemirror.md)

## Constraints

- 保護設定、GitHub App、秘密鍵、下書きリポジトリ（`fukuemon.dev-drafts` と試験用の非公開リポジトリ）、Access の設定は実装時に作成する。
- Zero Trust の初回登録は画面で行い、Access のアプリケーションとポリシーは既存の Terraform で管理する。
  - 無料プランは 50 人までで、初回登録に支払い方法の入力が必要だが請求はされない。
  - 出典: [Zero Trust Services Plans](https://www.cloudflare.com/plans/zero-trust-services/)
  - 出典: [Get started with Cloudflare One](https://developers.cloudflare.com/cloudflare-one/setup/)
  - Terraform の apply 用トークンに Account の `Access: Apps and Policies` の Edit 権限を追加する。ログインの方法も Terraform で管理するときだけ `Access: Identity Providers` の Edit 権限も追加する。
  - 出典: [API token permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)
  - 出典: [cloudflare_zero_trust_access_policy](https://github.com/cloudflare/terraform-provider-cloudflare/blob/main/docs/resources/zero_trust_access_policy.md)
  - 出典: [cloudflare_zero_trust_access_identity_provider](https://github.com/cloudflare/terraform-provider-cloudflare/blob/main/docs/resources/zero_trust_access_identity_provider.md)
  - リポジトリと Actions のログは公開されるため、運営者のメールアドレスは `.tf` に書かず、シークレットと `sensitive` 変数で渡す。
  - Access の設定を先に作成して確認してから、`admin` と `dev-admin` のホスト名を作成する。
- ログインに使う Cloudflare アカウントでは、2 段階認証を有効にすることを条件にする。
  - セッションの有効期限は 24 時間とし、Access の画面から既存セッションをいつでも無効化できる。
  - 出典: [Cloudflare as identity provider](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/cloudflare/)
  - 出典: [Session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)
- 下書きリポジトリの `drafts/<contentId>/` には、本文、画像、公開先の情報をまとめる。
  - ファイル構成の例は、`index.md`（本文）、`meta.json`（公開先のパスと書き始め時点の公開記事のバージョン）、`images/`（画像）。
  - 書き始め時点の公開記事のバージョンを公開先の情報に持つことで、編集中に公開済みの記事が先に変更されたことに公開前に気づける。
- GitHub Contents API でファイルの更新と削除を並列に送ると競合エラー（409）になるため、本文と画像の複数ファイルの保存や削除も Worker から 1 件ずつ順に送る。
  - 書き込みリクエストのレート制限はおおむね 1 分に 80 回、1 時間に 500 回である。
  - 出典: [REST API endpoints for repository contents](https://docs.github.com/en/rest/repos/contents)
  - 出典: [Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- Cloudflare Workers の無料プランは、1 リクエストあたり CPU 時間 10 ミリ秒、外部リクエスト 50 回、1 日 10 万回の上限がある。
  - Access JWT の検証と GitHub App の署名生成が CPU 時間 10 ミリ秒に収まるかは未確認のため、実装時に確認する。
  - 出典: [Cloudflare Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)
- 公開リポジトリのブランチ保護は、執筆アプリを本番に配置する前に、試験用のリポジトリでアプリが専用ブランチだけに書き込めることを確認してから設定する。
- 記事の公開をやめるときは削除ではなく、frontmatter の `status` を `archived` に変更する。

### 鍵が漏れたときに起きること

決めたブランチ保護とルールセットのもとで、漏れた鍵ごとに書き込まれるおそれのある範囲は次のとおり。

- 本番の GitHub App の秘密鍵: 公開リポジトリのアプリ専用ブランチと、下書きリポジトリ（`fukuemon.dev-drafts`）の読み書き。
  - 記事の `.md` と SVG を除く画像の追加と更新に限る条件は、`main` へマージするときに必須の検査で確認する。
- 開発用の GitHub App の秘密鍵: 試験用の非公開リポジトリの範囲だけ。公開リポジトリには届かない。
- Cloudflare Access のセッション Cookie: 有効期限（最長 24 時間）のあいだ、執筆アプリの画面から行える下書きの読み書きと記事の公開。
- Cloudflare の配信用トークン: 執筆アプリの Worker と、それが持つ GitHub App の秘密鍵に影響が及ぶ。

### 鍵とセッションを止める手順

本番の GitHub App の秘密鍵が漏れたときは、次の順で停止する。

1. GitHub の Settings から Applications を開き、対象の GitHub App のインストールを停止（Suspend）する。
   - インストールした側が画面で停止すると、App 側からは解除できない。発行済みの 1 時間のインストールトークンが秘密鍵の削除で即座に無効になるかは未確認のため、先に停止する。
   - 出典: [Suspending a GitHub App installation](https://docs.github.com/en/apps/maintaining-github-apps/suspending-a-github-app-installation)
2. Cloudflare Access の画面で、執筆アプリの既存セッションをすべて無効化する（Revoke existing tokens）。
   - 出典: [Session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)
3. GitHub App の新しい秘密鍵を生成する。
4. 古い秘密鍵を削除する。
   - 秘密鍵に有効期限はなく、最後の 1 つは新しい秘密鍵を作成するまで削除できない。
   - 出典: [Managing private keys for GitHub Apps](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
5. 公開リポジトリと下書きリポジトリのブランチ、pull request、コミットを確認し、身に覚えのない変更を戻す。
6. 身に覚えのない変更があったときは、公開リポジトリのワークフローが使う鍵も作り直す。
7. 新しい秘密鍵を `wrangler secret put` で Worker へ登録する。
8. GitHub App の停止を解除する。

ほかの鍵やセッションが漏れたときの手順は次のとおり。

- Cloudflare Access のセッション Cookie: Access の画面で「Revoke existing tokens」を実行し、ログインに使う Cloudflare アカウントのパスワードを変更する。
- Cloudflare の配信用トークン: Cloudflare でトークンを無効化し、正しいコードで Worker を再デプロイした後に、上の手順で GitHub App の秘密鍵も作り直す。

## Open Questions

### 未解決の論点

- 実機での確認項目（iOS とブラウザのバージョン、長文の選択、キーボード上のボタン、Android）は未確認（[本文の読み込みと保存](#本文の読み込みと保存)）。
- レスポンスごとの nonce を Worker から配布する手順は未確認（[レスポンスヘッダと CSP](#レスポンスヘッダと-csp)）。
- 下書きの自動保存の間隔は未決（[API](#api)）。
- アプリ専用ブランチの接頭辞の確定と `article-gate` への規則の追加は未決（[リクエストの確認](#リクエストの確認)）。
- 公開後に下書きを削除するとき、下書きが公開したバージョンと同じかを判定する方法は未決（[API](#api)）。
- 公開記事を開いて初めて下書きを作成するときの保存方法は未決（[本文の読み込みと保存](#本文の読み込みと保存)）。

### 未実装

- 記事と下書きの一覧、執筆画面、競合の選択画面、端末内の一時退避（[画面](#画面)）
- GitHub App による下書きと公開記事の読み書き API（[API](#api)）
- Access JWT、`Sec-Fetch-Site`、`Origin`、`Content-Type`、許可パスと拡張子の検証（[リクエストの確認](#リクエストの確認)）
- レスポンスヘッダと CSP の設定（[レスポンスヘッダと CSP](#レスポンスヘッダと-csp)）
