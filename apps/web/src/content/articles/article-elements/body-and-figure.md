---
contentId: article-elements-body-and-figure
title: 本文、表、コード、図
description: このサイトの記事が使う、本文、表、コードブロック、図の見え方と、それぞれの置き方を説明する。
tags: [記事の構成要素]
status: published
publishedAt: 2026-11-14
order: 1
---

このシリーズは、このサイトの記事で出会う要素を、実物を見せながら説明する。
この記事では、どの記事にも出てくる、本文、表、コードブロック、図を取り上げる。

## 本文

本文は、段落、箇条書き、引用で組む。

- 箇条書きの 1 つ目
- 箇条書きの 2 つ目
  - 入れ子の項目

1. 番号付きの 1 つ目
2. 番号付きの 2 つ目

> 引用の段落である。

文中の `inline code` は、等幅の字で出る。
記事の中のリンクは、同じシリーズの [シリーズの前後のリンク](/articles/article-elements/series-links) のように張る。
外部のリンクは [Pele](https://pele.run/) のように置く。

## 表

表は、本文の幅に収まるときは、そのまま出る。

| 項目 | 値                 |
| ---- | ------------------ |
| 形式 | `page`             |
| 図   | ビルドのときに SVG |

列が多く、本文の幅に収まらない表は、枠の中で横に送る。
あふれているときだけ、枠の右端が薄くなる。

| 列 1           | 列 2           | 列 3           | 列 4           | 列 5           | 列 6           |
| -------------- | -------------- | -------------- | -------------- | -------------- | -------------- |
| 横に送る表の値 | 横に送る表の値 | 横に送る表の値 | 横に送る表の値 | 横に送る表の値 | 横に送る表の値 |

## コードブロック

コードブロックは、言語ごとに色が付く。
ファイル名を持つコードブロックは、上に名前の帯が付く。

```ts title="article-pages.ts"
export function articleHref(id: string): string {
  // シリーズの記事は id の先頭がディレクトリ名になる
  return `/articles/${id}`;
}
```

端末のコマンドも、同じ形で出る。

```sh
pnpm --filter @fukuemon/web build
```

ファイル名のないコードブロックは、帯を持たない。

```ts
export function untitledArticleHref(id: string, base: string): string {
  return base + id;
}
```

横に長い行は、折り返さず、コードブロックの中で横に送る。

```sh title="long-line.sh"
pnpm --filter @fukuemon/web exec astro build --site https://fukuemon.dev --outDir ./dist-check --root ./apps/web --verbose --devOutput
```

どのコードブロックにも、コピーのボタンが出る。
押すと、コードがクリップボードに入り、吹き出しが出る。

### 見出しの直後のコードブロック

見出しの直後にコードブロックが続くときも、同じ形で出る。

```ts
export function headingFollowedHref(id: string, base: string): string {
  return base + id;
}
```

## 図

図は、ページを開いたときに、すでに SVG として組まれている。
読む人のブラウザが、図のために別のライブラリを読み込むことはない。
次の図は、原稿が記事のページになるまでを示す。

```mermaid
flowchart LR
    md["原稿 (Markdown)"] --> remark["remark と rehype"]
    remark --> pele["Pele で SVG にする"]
    remark --> ec["Expressive Code"]
    pele --> html["記事の HTML"]
    ec --> html
    click md href "/articles/article-elements/series-links"
```

`accTitle` で題を付けた図は、題が「大きく見る」のボタンの読み上げの名前になる。

```mermaid
flowchart LR
    accTitle: 公開までの流れ
    draft[下書き] -->|確認| release[公開]
```

## 画像

画像のファイルは、本文の幅に縮めて出る。
図と画像は、押すか「大きく見る」のボタンで、面の中に本来の大きさで出る。

![横に長い図の例](./sample-diagram.svg)

![画面の例](./sample-screen.png)

リンクを付けた画像は、押すとリンクの先へ移る。

[![シリーズの前後のリンクの記事へ](./sample-screen.png)](/articles/article-elements/series-links)
