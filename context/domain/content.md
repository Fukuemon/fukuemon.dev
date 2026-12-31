---
type: context
title: コンテンツ
description: 記事の公開の状態の遷移、contentId と関連とシリーズの不変条件、著者がしてはいけないこと
status: stable
---

# コンテンツ

schema と関係グラフの設計は [Content Model の Design Doc](../../packages/content-model/DesignDoc.md) にある。

## States and Transitions

- `draft` のコンテンツは dev server でだけ表示される。
- `published` のコンテンツは build で書き出される。
  - 本番向けのビルド（`SITE_DEPLOY_TARGET=prod`）は、サンプル記事（`articles/article-elements/`）とそのシリーズを読み込まない。
- `archived` のコンテンツは、`draft` と同じく dev server でだけ表示され、build では書き出されない。
- 著者は frontmatter の `status` を `draft` から `published` に書き換えて公開する。
- 著者は `status` を `published` から `archived` に書き換えると、build の出力からそのコンテンツを外せる。
- `related` が `draft` か `archived` のコンテンツを指してもビルドは失敗しない。build の出力の関連には含まれない。

## Invariants

- `contentId` は、すべての記事の間で一意である。重複があるとビルドが失敗する。
- `related` に書いた `contentId` は、実在するコンテンツを指す。解決できない参照があるとビルドが失敗する。
- 関連は `contentId` から `contentId` への片方向の辺であり、逆向きはビルド時に導出する。
- 関連は `related` に書いたものだけであり、分類やシリーズから自動では作成しない。
- `articles/<series>/` のディレクトリが 1 つのシリーズになる。ディレクトリの入れ子は 1 階層までで、それより深いとビルドが失敗する。
- シリーズのディレクトリは `index.md` を持ち、タイトルと説明を書く。無いとビルドが失敗する。
- シリーズ内の記事は `order` を書き、1 つのシリーズ内で重複させない。書いていないか重複するとビルドが失敗する。
- シリーズに入れない記事（`articles/` の直下）は `order` を書かない。書くとビルドが失敗する。
- `format` は `page` だけを受け付ける。ほかの値を書くとビルドが失敗する。
- 記事の追加は、Markdown の 1 枚の作成で完結する。新しいシリーズを作るときだけ `index.md` を追加する。索引ページは手動で修正しない。

## Prohibitions

- 公開した後に `contentId` を変えない。
  - URL を変えても関連が切れないよう、`contentId` を関係の主キーにしている。
- `contentId` に日付や連番を入れない。
  - 改名の動機になるため。
- `related` を両方のコンテンツに書かない。
  - 片方の書き忘れで不整合が生じるため。
- 直下の記事に、後でシリーズへ移すつもりで `order` を書かない。
- `articles/` 内のシリーズのディレクトリの下に、さらにディレクトリを作らない。
