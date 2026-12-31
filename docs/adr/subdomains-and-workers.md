# 訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる

## 決定

- 次のどれかに当たるものだけをサブドメインに分ける。
  - 訪問者が書いたコードを実行するもの
  - サイトと異なるレスポンスヘッダかアクセス認証が必要なもの
  - サイトとは別に構築して別に deploy する独立したアプリ
- サブドメインに分ける条件に当たらないものは `fukuemon.dev` に置く。
- 1 つのアプリは 1 つの Worker と 1 つのホスト名に割り当て、1 つの Worker にパスを分けて複数のアプリを置かない。

## 理由（Why）

- 訪問者のコードを別の origin で実行すると、サイトが保存したデータにアクセスできない。
- アプリごとに deploy のタイミングとレスポンスヘッダを分けられる。
- 新しいアプリを追加するときに、配置先を規則で決められる。

## 捨てた案とトレードオフ

- **不採用案**: サイトの全てを `fukuemon.dev` 配下のパスに置く案は、訪問者のコードがサイトと同じ origin で動作し、cross-origin isolation のヘッダをサイトのパスごとに書き分けることになるため採用しない。
- **受け入れた制約**: アプリを追加するたびに、Worker、ホスト名、Terraform の custom domain が増える。

## 見直す条件

- 訪問者が書いたコードをサイトの origin のデータから分離する別の手段を使うようになったとき。

## 関連

- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [基盤](../../infra/DesignDoc.md)
- [レスポンスヘッダ](../../context/operations/headers.md)
- [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md)
- [playground-as-one-app](playground-as-one-app.md)
