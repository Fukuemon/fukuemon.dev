---
type: feature-design
title: Content Model
description: 記事とシリーズの schema、安定した識別子 contentId、シリーズの構造のチェック、相互参照のグラフ、ContentRef を持つパッケージの目的、範囲、構成、制約
status: stable
governs:
  - packages/content-model/
verified_commit: unverified
---

# Content Model

## Purpose

Content Model は、記事を同じ一覧に載せ、シリーズにまとめ、互いを参照できるようにする。  
運営者が Markdown を 1 枚書くだけで記事が一覧とシリーズに載ること（[PRD の Success Metrics](../../docs/PRD.md#success-metrics)）を支える。  
全体の構成は [Design Doc](../../docs/design/DesignDoc.md#components) にある。

パッケージを `apps/web` から分けるのは、Astro を起動せずに単体テストでき、データソースを差し替えても使い続けられるようにするためである。  
ADR-0003: [@fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする](adr/0003-astro-independence.md)

## Scope

持つもの。

- 記事の schema とシリーズの schema
- 安定した識別子 `contentId` と、一意であることのチェック
- シリーズの構造と、シリーズの中の読む順のチェック
- 相互参照のグラフの構築、解決できない参照の検出、逆参照の導出
- 一覧のページに渡す `ContentRef` の型と、記事の目次の組み立て

持たないもの。

- ページの表示と、collection と loader の結線。`apps/web` が持つ。
- 分類ごとの索引のページ。分類は一覧での絞り込みにだけ使う。
- CMS や別のデータソースの実装。
- プレイグラウンドのプロジェクト。`@fukuemon/playground-project` が持つ。

## Structure and Flow

次の図は、Astro に依存しないこのパッケージと、`apps/web` の中の結線を示す。

```mermaid
flowchart TD
    subgraph cm ["@fukuemon/content-model（Astro に依存しない）"]
        schema["schema<br/>記事とシリーズの schema"]
        series["series<br/>シリーズの構造のチェック"]
        graph["graph<br/>相互参照のグラフ"]
        types["types<br/>ContentRef"]
        toc["toc<br/>記事の目次"]
    end
    subgraph web ["apps/web"]
        config["content.config.ts<br/>collection と loader の結線"]
        loader["記事の loader"]
        lib["lib/content<br/>ページが使う読み出しの関数"]
        pages["ページ"]
    end
    ac["astro:content"]
    config --> schema
    config --> loader
    loader -->|"記事のパスと order"| series
    config --> ac
    lib --> ac
    lib -->|"下書きを含む全ての記事"| graph
    lib -->|"公開する記事"| types
    pages -->|"ContentRef"| lib
```

### 読み込みのときのチェック

記事の loader は、記事を読んだ後に、シリーズの構造と `order` を確認し、違反があればビルドを失敗させる。  
チェックをページの描画に任せると、そのページを書き出さないビルドでチェックが抜けるためである。

### グラフの構築

記事の集まりを読む関数は、相互参照のグラフを組む関数を通る。  
グラフは、`contentId` の重複、解決できない `related`、両方向を手で書いた `related` で、ビルドを失敗させる。  
グラフには、下書きを含む全ての記事を渡す。

## Constraints

- `contentId` は発行した後に変えない。ファイルを改名すると URL は変わり、`contentId` は変わらない。不変条件は [context/domain/content.md](../../context/domain/content.md) にある。
- 記事の関係は片方向だけを書き、逆方向はグラフが導く。
  - ADR-0003: [@fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする](adr/0003-astro-independence.md)
- 記事の集まりを読む関数を足すときは、グラフを組む関数を通す。通さないと、そのページだけを書き出すビルドでグラフのチェックが抜ける。
- 解決できない参照は、警告でなく失敗にする。静的なサイトでは「関連が表示されない」形で、目視で気づけずに誤るためである。
- グラフから下書きを除かない。下書きを指す `related` が、解決できない参照として扱われるためである。
- `tags` を 1 つ以上必須にする。一覧の分類の列に、必ず値が入る状態を保つためである。
- schema は、実装した形式の値だけを受け付ける。実装していない形式を受け付けると、ビルドを通った記事が表示のときに崩れるためである。
  - ルートの ADR-0008: [コンテンツの種別を記事の 1 つにし、構成を記事の形式で表す](../../docs/adr/0008-single-content-type.md)
- 記事とシリーズは、別の collection にする。1 つの schema にまとめると、記事の必須の項目が欠けた原稿がシリーズの schema で通るためである。
- このパッケージは Astro に依存しない。チェックは [context/codebase.md](../../context/codebase.md#dependency-rules) の規約 2 にある。

## Open Questions

なし
