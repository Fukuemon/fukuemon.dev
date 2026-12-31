---
id: site-settings-dialog
title: 表示の設定ダイアログ
kind: dialog
roles: [訪問者]
viewports: [desktop, mobile]
---

# site-settings-dialog 表示の設定ダイアログ

## 概要

トップの庭の「表示の設定」ボタンから開くポップオーバー形式のダイアログ。  
訪問者がサイト全体のアニメーション、トップの 3D 表示（WebGL）、立体の庭の季節・時間帯を切り替えたり、初回イントロを再生したりするために使う。  
Esc キーを押したときは閉じて「表示の設定」ボタンへフォーカスを戻し、ダイアログの外を押したときはダイアログを閉じる。

## 状態

- open: 展開表示（アニメーションと 3D 表示がともにオンで、全項目を操作できる状態）
- intro-disabled: イントロ再生不可（アニメーションまたは 3D 表示のいずれか、または両方がオフで「イントロをもう一度見る」ボタンが無効な状態）

## 画面

<!-- screens:snapshots:start（生成。直すときは PNG を撮り直し、generate-screen-snapshots.mts を流す） -->

=== "展開表示"

    === "desktop"

        ![展開表示（desktop）](../_snapshots/site-settings-dialog/open.desktop.marked.png)

    === "mobile"

        ![展開表示（mobile）](../_snapshots/site-settings-dialog/open.mobile.marked.png)

=== "イントロ再生不可"

    === "desktop"

        ![イントロ再生不可（desktop）](../_snapshots/site-settings-dialog/intro-disabled.desktop.marked.png)

    === "mobile"

        ![イントロ再生不可（mobile）](../_snapshots/site-settings-dialog/intro-disabled.mobile.marked.png)

<!-- screens:snapshots:end -->

## 画面表示時

- ダイアログを開く直前に `html` 要素の属性から現在の設定値を読み取り、各スイッチの `aria-checked`、季節・時間帯ボタンの `aria-pressed`、「イントロをもう一度見る」ボタンの `aria-disabled` を同期する。
  - アニメーションと 3D 表示がともにオンのとき、状態 `open` を表示する。
  - アニメーションまたは 3D 表示のいずれかがオフのとき、状態 `intro-disabled` を表示する。
- 「表示の設定」ボタンの位置と画面サイズからダイアログの表示位置と最大幅・最大高さを算出し、ボタンの上へ右端を揃えて表示する。  
  画面サイズが変わったときも位置を再計算する。
- `localStorage` を読めない端末のとき、アニメーションと 3D 表示（WebGL）の設定値は OS の設定から決め、切り替えた値は開いているページにだけ適用する。
- `localStorage` を読めない端末で、かつ OS が動きを減らす設定のとき、3D 表示（WebGL）をオンにできない。
- `localStorage` を読めない端末のとき、立体の庭表示で季節か時間帯を選んでも、読み込み直したページでは自動に戻る。

## 構成要素

<!-- prettier-ignore-start -->
<!-- screens:elements:start（生成。直すときはコードの構成要素の定義を直し、generate-screen-elements.mts を流す） -->
| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |
| --- | --- | --- | --- |
| 1 | ダイアログ本体 | 表示 | `site-settings-dialog` |
| 1-1 | ダイアログ見出し | 表示 | `site-settings-dialog-title` |
| 1-2 | 「アニメーション」スイッチ | 操作 | `site-settings-dialog-motion` |
| 1-3 | 「3D 表示（WebGL）」スイッチ | 操作 | `site-settings-dialog-garden` |
| 1-4 | 季節の選択グループ | 表示 | `site-settings-dialog-season` |
| 1-5 | 季節の選択ボタン | 操作 | `site-settings-dialog-season-{value}` |
| 1-6 | 時間帯の選択グループ | 表示 | `site-settings-dialog-time` |
| 1-7 | 時間帯の選択ボタン | 操作 | `site-settings-dialog-time-{value}` |
| 1-8 | 「イントロをもう一度見る」ボタン | 操作 | `site-settings-dialog-intro-again` |
<!-- screens:elements:end -->
<!-- prettier-ignore-end -->

## 構成要素の詳細

### ダイアログ本体

#### 概要

HTML の `popover` 属性（`role="dialog"`）で構成された表示の設定パネル本体。

#### 表示

- 開くとき、「表示の設定」ボタンの上へ右端を揃えて表示し、画面サイズに合わせて最大幅と最大高さを調整する。
- 立体の庭表示中に開いたとき、画面の下端にある庭の中の移動帯に隠れないよう、その帯より手前に表示する。
- 立体の庭を表示しているトップで開いたとき、透過ガラスの面で表示する。
- 立体の庭を表示していないトップで開いたとき、不透明の面で表示する。

#### 操作

- 開いているときに Esc キーを押したとき、ダイアログを閉じて「表示の設定」ボタンへフォーカスを戻す。
  - ダイアログを閉じる
- 開いているときにダイアログの外を押したとき、ダイアログを閉じる。
  - ダイアログを閉じる

### ダイアログ見出し

#### 概要

ダイアログのタイトル「表示の設定」（`<h2>`）。  
ダイアログの `aria-labelledby` の参照先となる。

### 「アニメーション」スイッチ

#### 概要

サイト全体の動きのオン・オフを切り替えるスイッチ。

#### 操作

- 押したとき、`html` の `data-motion` 属性と `localStorage` の `fd-motion` を切り替え、設定変更イベントを送る。
- オフに切り替えたとき、サイト全体のアニメーションと庭のパーティクルを止め、庭のカメラが途中の動きを見せずに近い場所の絵へ切り替わり、状態 `intro-disabled` を表示する。
  - 状態 `intro-disabled` を表示する
- オンに切り替えたとき、3D 表示（WebGL）もオンであれば状態 `open` を表示する。
  - 状態 `open` を表示する

### 「3D 表示（WebGL）」スイッチ

#### 概要

トップの庭を 3D 表示するか通常のページとして表示するかを切り替えるスイッチ。

#### 操作

- 押したとき、`html` の `data-garden` 属性と `localStorage` の `fd-garden` を切り替え、設定変更イベントを送る。
- 立体の庭表示中にオフに切り替えたとき、立体の庭を停止して通常のページ表示へ戻し、状態 `intro-disabled` を表示する。
  - 状態 `intro-disabled` を表示する
- 立体の庭表示中にオフに切り替えたとき、読んでいた文が画面に残るように、スクロールの位置を保つ。
- 通常ページ表示中にオンに切り替えたとき、ページを読み込み直して立体の庭を表示する。

### 季節の選択グループ

#### 概要

季節を選ぶ 5 つのボタンを 1 行のバー（`role="group"`）にまとめたコンテナ。

#### 表示

- 5 つのボタンを同じ幅で 1 行に並べる。

### 季節の選択ボタン

#### 概要

立体の庭の季節を選ぶボタン。  
選択肢は「自動」（`auto`）、「春」（`spring`）、「夏」（`summer`）、「秋」（`autumn`）、「冬」（`winter`）の 5 つで、選択中のボタンに `aria-pressed="true"` を付ける。

#### 操作

- 現在値と異なるボタンを押したとき、`html` の `data-season-setting` 属性と `localStorage` の `fd-season` を更新する（`auto` を選んだときは `localStorage` のキーを削除する）。
- 立体の庭表示中に現在値と異なるボタンを押したとき、ページを読み込み直して選んだ季節の庭を表示する。
- 現在値と同じボタンを押したとき、何も変更せず読み込み直さない。

### 時間帯の選択グループ

#### 概要

時間帯を選ぶ 5 つのボタンを 1 行のバー（`role="group"`）にまとめたコンテナ。

#### 表示

- 5 つのボタンを同じ幅で 1 行に並べる。

### 時間帯の選択ボタン

#### 概要

立体の庭の時間帯を選ぶボタン。  
選択肢は「自動」（`auto`）、「朝」（`morning`）、「昼」（`day`）、「夕」（`evening`）、「夜」（`night`）の 5 つで、選択中のボタンに `aria-pressed="true"` を付ける。

#### 操作

- 現在値と異なるボタンを押したとき、`html` の `data-time-setting` 属性と `localStorage` の `fd-time` を更新する（`auto` を選んだときは `localStorage` のキーを削除する）。
- 立体の庭表示中に現在値と異なるボタンを押したとき、ページを読み込み直して選んだ時間帯の庭を表示する。
- 現在値と同じボタンを押したとき、何も変更せず読み込み直さない。

### 「イントロをもう一度見る」ボタン

#### 概要

トップ画面を初回訪問と同じ水墨の門のイントロ付きで開き直すボタン。

#### 活性

- 展開表示のとき、押せる。
- イントロ再生不可のとき、`aria-disabled="true"` となり、押しても遷移しない。

#### 操作

- 展開表示のときに押したとき、URL クエリ `intro` を付けてトップの庭を開き直す。
  - 遷移: `top-garden`（`intro`）
