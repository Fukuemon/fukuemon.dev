---
type: context
title: pull request へのエビデンス添付
description: gh --attach を使った pull request のスレッド投稿、本文表への反映、撮り直し、添付確認と移行手順
status: stable
governs:
  - .github/pull_request_template.md
  - agent-harness.json
verified_commit: a41698a2
---

# pull request へのエビデンス添付

撮影方針、保存先、撮影ツールと環境は [エビデンス](evidence.md) にある。

## GitHub での添付前提

ファイルは `gh` の `--attach` で pull request の会話コメントにアップロードする。  
`gh` の振る舞いのうちリポジトリによらない仕様（参照の書き換え、重複ファイル・一部失敗時の挙動、`-F` での本文置き換え）は、スキル `capture-evidence` の `references/github.md` にある。

- `--attach` は `gh` 2.99 以降にある。先に `gh pr comment --help` で有無を確認し、無ければ `mise which gh` のパスを使う。
- アップロードには `gh` でログインしたアカウントに pull request へのコメントと本文編集の権限が必要。
  - リポジトリが public のため添付動画は誰でも閲覧でき、story などのダミーデータだけを写す。
- ファイルサイズ上限は [Attaching files](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files) で、文字数上限は [Repository limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits) の Text limits で確認する。
  - 上限を超えるときは観点を分けて短く撮り直す。

## スキルの手順と違う点

- スレッドは pull request の会話コメントで作る。観点ごとの返信に分けず、観点の表、撮影条件、観点ごとの判定値と `<details>` をまとまりごとに 1 件のコメントへまとめる。
  - 上限を超えるときと一部観点だけを撮り直したときだけコメントを追加し、先頭へ最初のコメントへのリンクを置く。
- 本文更新にスキル `capture-evidence` の `scripts/update-pr-body.mts` を使わない。
  - pull request テンプレートの `## 検証とエビデンス` に条件・期待結果・確認の方法・結果・エビデンスの表を並べ、動画は「エビデンス」列のセルへ直接書く。

## 添付の手順

1. 観点のまとまりごとに、スレッド下書きを `.ai-out/evidence/prs/<番号>/thread-<番号>-<話題>.md` に書く。
   - 先頭に観点の表と撮影条件（撮影コミット、viewport、データ）を置き、観点ごとに判定値と spec・実行出力の `<details>` を並べる。
   - 表の「エビデンス」列のセルへ、次の形で動画を 1 本ずつ書く（閉じて表示され、開くとその場で再生できる）。

     ```html
     <details>
       <summary><観点名> 改修後の動画</summary>
       <video src="<URL>" controls muted></video>
     </details>
     ```

   - 初回投稿の下書きでは動画参照を `![<名前>](./.ai-out/evidence/prs/<番号>/videos/<フォルダ>/<ファイル>.mp4)` にして `--attach` に渡す。投稿後に控えた URL を `<video>` の `src` へ書き換えて同じコメントを更新する。
   - `<video src="./.ai-out/...">` のまま `--attach` に渡さない。`src` は書き換わらず、無名の URL 行がコメント末尾へ追加される。

2. 利用者が下書きを確認してからコメントを投稿する。
3. 投稿したスレッドを pull request 画面で確認し、修正点があれば同じコメントを書き換える。
4. スレッドの動画 URL を本文の「検証とエビデンス」表に並べ、表の上にスレッドコメントへのリンクを置く。

## コメントの投稿と本文への反映

- リポジトリのルートで `gh pr comment <番号> -F <下書き> --attach <動画> ...` を実行する。
- 標準出力に出る URL（`https://github.com/Fukuemon/fukuemon.dev/pull/<番号>#issuecomment-<ID>`）と末尾の `<ID>` を控える。
  - コメント一覧の末尾から ID を取得すると、別コメントが混入したときに誤って書き換える。
- コメントの書き換えは、控えた `<ID>` へ `gh api -X PATCH repos/Fukuemon/fukuemon.dev/issues/comments/<ID> -F body=@<直した本文>` を実行する。
- 一部のファイルがアップロードされなかったときは再投稿せず、スレッドへ追加するコメントでアップロードする。
- `<video src="./.ai-out/...">` のまま投稿したときも再投稿しない。各 URL の `curl -sL <URL> | wc -c` と元動画の `wc -c` を照合して `src` を書き換える。
- 本文は `gh pr view <番号> --json body -q .body` で `.ai-out/evidence/prs/<番号>/pr-body.orig.md` へ取得する。「検証とエビデンス」の表だけを修正し、`gh pr edit <番号> -F <本文>`（`--attach` なし）で書き戻す。
  - スレッドの下書きから本文を作り直さない。画面で修正した本文が消えるため。
  - 表のセルでは URL 単体行や `![<名前>](<URL>)` は再生できないため `<video>` タグを使う。本文が文字数上限を超えたら表を本文に残し、`<details>` の中身はスレッドだけに置く。

## 撮り直し・確認・移行

- 一部観点だけの撮り直しは、スレッドに追加するコメントで動画と理由を投稿し、利用者確認後に本文表の該当 `<video>` の `src` だけを書き換える。
- 見た目や構造を大きく見直したときは、一時コメントに `--attach` でアップロードして取得した URL で元のコメント（動画・判定値・spec・出力・撮影コミット）を書き換える。
  - 元コメントで再生を確認した後に一時コメントを 1 件ずつ削除し、未ログイン状態で元コメントと本文表の URL を取得できることを確認する（取得できなければアップロードし直す）。その後、撮り直し通知の短いコメントを 1 件追加する。
- 添付確認はコメントと本文それぞれで `user-attachments/assets/` の数と `./.ai-out/` の残存数（0 件）を照合する。
  - pull request の画面にログインして開き、閉じた `<details>` が表示され、開くと再生できることを確認する。ログインしていない画面では動画はリンクとして表示される。

```sh
gh api repos/Fukuemon/fukuemon.dev/issues/comments/<ID> --jq .body | grep -o 'github.com/user-attachments/assets/' | wc -l
gh api repos/Fukuemon/fukuemon.dev/issues/comments/<ID> --jq .body | grep -c '](\./\.ai-out/'
gh api repos/Fukuemon/fukuemon.dev/pulls/<番号> --jq .body | grep -o 'github.com/user-attachments/assets/' | wc -l
gh api repos/Fukuemon/fukuemon.dev/pulls/<番号> --jq .body | grep -c '](\./\.ai-out/'
```

- 過去 pull request のコメント動画はアップロードし直さずに本文表へ移す。`gh api --paginate` で `user-attachments` を含むコメントから URL を抜き出して表に並べ、上の確認コマンドで件数を照合する。
