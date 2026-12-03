# ADR-0001: ドキュメントサイトを Zensical でビルドし、カタログをサブパスに並べて、custom domain だけで配信する

`docs/` を Zensical でビルドし、`packages/ui` の Storybook を `catalog/` に並べた 1 つの出力を、`docs.fukuemon.dev` の custom domain だけで配信する。  
PRD の読み手は運営者で、draft の文書を検索に出さないので、検索エンジンにインデックスさせない。  
buddy とパッケージ docs-site と設定、手順、スキルを共有でき、カタログを配信する Worker が無くなるためである。

## Considered Options

- カタログを別の Worker に置き、`design.fukuemon.dev` で公開する: パッケージ docs-site の組み立てを使えず、deploy の workflow を 2 つ保つので、やめた。

# infra/adr/
