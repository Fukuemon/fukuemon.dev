---
type: feature-design
title: Go の実行環境
description: 訪問者の Go のコードを WASM で Web Worker の中で実行し、テストする GoRunner と、WASM のビルドと配信の目的、範囲、構成、制約
status: draft
governs:
  - packages/go-runtime/
verified_commit: unverified
---

# Go の実行環境

## Purpose

`@fukuemon/go-runtime` は、訪問者の Go のコードをブラウザの Web Worker 内で実行し、テストする。  
現在の実装は、Yaegi インタプリタの WASM で動かす（`go/go.mod`）。

- packages/go-runtime の ADR: [Go のコードを、Go のコンパイラとリンカの WASM でブラウザの中でビルドする](adr/go-compiler-wasm.md)
- ルートの ADR: [AI のエージェントの SQL の操作は入力欄の SQL と結果の表を変えず、Go の操作は今のファイルを実行する](../../docs/adr/ai-operations-for-sql-and-go.md)

## Scope

持つもの。

- `GoRunner` の型と、Web Worker で動かす実装（`@fukuemon/go-runtime/worker`）
- import のパスと、テストを持つ package を求める関数
- WASM にする Go のコード（`go/`）と、そのビルドの script

持たないもの。

- Go のペイン。`/code/` の画面は、Go のペインをまだ持たず、この package を import しない。  
  `apps/playground` はこの package に依存せず、`dev` と `build` で WASM をビルドしない。

## Structure and Flow

```text
packages/go-runtime/
  src/          GoRunner の型、import のパスとテストを持つ package を求める関数
    worker/     Web Worker で動かす GoRunner の実装、Web Worker の fetch を差し替える処理
  go/           WASM にする Go のコード。訪問者のファイルを実行する処理
  scripts/      WASM のビルド
```

型は `src/index.ts` にある。

- `GoRunner` は、読み込みの段階の store（`phase`）、`load`、`run`、`test` を持つ。`run` と `test` は、出力を `onOutput` で順次渡し、`done` と `stop` を持つ実行を返す。
- `load` は、WASM を取得してページのメインスレッドで 1 度だけコンパイルする。実行のたびに、コンパイルした `WebAssembly.Module` を新しい Web Worker に渡す。
- `stop` は Web Worker を終了させる。無限ループでも止まり、次の実行は新しい Web Worker で動く。
- 標準出力と標準エラーは、1 つの出力として出た順に渡す。エラー内のファイルパスは、ツールのルートからのパスにする。

ファイル構成と実行範囲は次のとおり。

- ファイルはディレクトリに分けて持つ。訪問者が作った空のディレクトリも一覧に表示して保存する。
- ルートディレクトリの import パスは、ルートの `go.mod` の `module` 行から読み込み、無いときは `play` にする。ディレクトリ内の package は `<モジュールの名前>/<ディレクトリ>` で import する。ローカル環境の Go と同じ書き方にし、ファイルをコピーすれば `go run` で動くようにするため。
- `run` はルートディレクトリ直下の `main` package を実行する。`test` はテストファイル（`_test.go`）を持つ全ての package を名前順に実行する。
- テストは、package ごとに Web Worker と WASM インスタンスを作り直す。`testing.Main` が `os.Exit` で終了するため。package ごとに、`go test` と同じ `ok` か `FAIL` の行を追加する。
- 終了コードは、正常終了が 0、コンパイルエラーとテスト失敗が 1、panic が 2、`os.Exit` は渡した値。

## Constraints

- インタプリタに渡す symbol は標準ライブラリだけである。ソースを読むファイルシステムには、訪問者のファイルだけを `src/<モジュールの名前>/` に置く。
- Web Worker は、インタプリタを起動する前に自身の `fetch` を、同じ origin へのリクエストだけを通すものに差し替える。
- `build` の script は、`go/` を `GOOS=js GOARCH=wasm` でビルドする。WASM はコミットしない。
- WASM は 2 つのファイルに分けて配信する。全体が Cloudflare Workers の静的アセットの 1 ファイル上限（25 MiB）を超えるため。ブラウザは 2 つを順に連結し、取得しながらコンパイルする。
- Go の `lib/wasm/wasm_exec.js` は `src/worker/vendor/` にコミットする。ビルドスクリプトは、mise でインストールした Go のものと中身を比較し、異なるときは失敗する。
- React と、workspace のどの package にも dependencies で依存しない。

## Open Questions

- [go-compiler-wasm](adr/go-compiler-wasm.md) はコンパイラとリンカの WASM でビルドすると決めているが、現在の実装は Yaegi で動く。実装を ADR に合わせる作業は、まだ決まっていない。
- 同じ origin への `fetch` だけを通す現在の実装は、下のルートの ADR とも食い違う。
  - ルートの ADR: [訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない](../../docs/adr/go-sandbox-origin.md)
