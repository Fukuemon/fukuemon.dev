# 訪問者のコードを動かすもの、違うヘッダか認証が要るもの、別に deploy する独立したアプリだけをサブドメインに分け、1 つのアプリを 1 つの Worker と 1 つのホスト名に割り当てる

## 決定

- 訪問者が書いたコードを動かすもの、サイトと違うレスポンスヘッダかアクセスの認証が要るもの、サイトと別に作って別に deploy する独立したアプリだけを、サブドメインに分ける。
- サブドメインに分ける条件に当たらないものは、`fukuemon.dev` に置く。
- 1 つのアプリは 1 つの Worker と 1 つのホスト名に割り当て、1 つの Worker にパスを分けて複数のアプリを置かない。

## 理由（Why）

- 訪問者のコードを別の origin で動かすと、サイトが保存したデータに届かない。
- アプリごとに、deploy の時期とレスポンスヘッダを分けられる。
- 新しいアプリを足すときに、置き場を規則で決められる。

## 捨てた案とトレードオフ

- **不採用案:** サイトの全てを `fukuemon.dev` の下のパスに置く案は、訪問者のコードがサイトと同じ origin で動き、cross-origin isolation のヘッダをサイトのパスごとに書き分けることになるので採らない。
- **受け入れた制約:** アプリを足すたびに、Worker、ホスト名、Terraform の custom domain が増える。

## 見直す条件

- 訪問者が書いたコードを、サイトの origin のデータから隔てる別の手段を使うようになったとき。

## 関連

- [fukuemon.dev Design Doc](../design/DesignDoc.md)
- [基盤](../../infra/DesignDoc.md)
- [レスポンスヘッダ](../../context/operations/headers.md)
- [cloudflare-workers-static-assets](cloudflare-workers-static-assets.md)
- [playground-as-one-app](playground-as-one-app.md)
