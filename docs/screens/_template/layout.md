---
id: sample-layout
title: <共通レイアウトの日本語名>
kind: layout
viewports: [desktop, mobile]
---

# sample-layout <共通レイアウトの日本語名>

## 概要

<!-- 全ての画面に共通して出す領域（ヘッダー、全体のナビゲーション、ログインの状態）と、その領域が守る業務上の制約を 1〜3 文で書く。画面 ID は agent-harness.json の screens.layout に書く -->

## 状態

- guest: 未ログイン
- signed-in: ログイン済み

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "未ログイン"

    未撮影

=== "ログイン済み"

    未撮影

<!-- screens:snapshots:end -->

## 構成要素

<!-- screens:elements:start（生成。直すときは Story かコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | コンポーネント | 要素 ID（data-testid） |
| --- | --- | --- | --- | --- |
| 1 | 全体のナビゲーション | 表示 | GlobalNavigation | |
| 1-1 | 「サンプルの一覧」の項目 | 操作 | GlobalNavigation | `sample-layout-samples` |
| 2 | ログインの状態 | 表示 | （HTML） | |
<!-- screens:elements:end -->

## 構成要素の詳細

### 全体のナビゲーション

#### 概要

全ての画面の左に置き、機能ごとの一覧の画面へ移る項目を並べる。今の画面の機能の項目を選択中にする。

### 「サンプルの一覧」の項目

#### 操作

- 押したとき、サンプルの一覧の画面へ移る。
  - 遷移: `sample-list`

### ログインの状態

#### 表示

- 未ログインのとき、「ログイン」ボタンを表示する。
- ログイン済みのとき、利用者の名前を表示する。

## 未確認事項

<!-- 未決の仕様があれば箇条書きで書く。無ければこのセクションごと省いてよい -->
