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

`@fukuemon/go-runtime` は、訪問者の Go のコードを、ブラウザの Web Worker の中で実行し、テストする。  
今の実装は、Yaegi のインタプリタを WASM にしたもので動かす（`go/go.mod`）。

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

- `GoRunner` は、読み込みの段階の store（`phase`）、`load`、`run`、`test` を持つ。`run` と `test` は、出力を `onOutput` で少しずつ渡し、`done` と `stop` を持つ実行を返す。
- `load` は、WASM を取得して、ページのメインスレッドで 1 度だけコンパイルする。実行のたびに、コンパイルした `WebAssembly.Module` を新しい Web Worker に渡す。
- `stop` は Web Worker を終了させる。無限ループでも止まり、次の実行は新しい Web Worker で動く。
- 標準出力と標準エラーは、1 つの出力として、出た順に渡す。エラーの中のファイルのパスは、ツールのルートからのパスにする。

ファイルの形と、実行する範囲は次のとおり。

- ファイルは、ディレクトリに分けて持つ。訪問者が作った空のディレクトリも、一覧に出して保存する。
- ルートのディレクトリの import のパスは、ルートの `go.mod` の `module` の行から読み、無いときは `play` にする。ディレクトリの package は `<モジュールの名前>/<ディレクトリ>` で import する。ローカルの Go と同じ書き方にして、ファイルをコピーすれば `go run` で動くようにするためである。
- `run` は、ルートのディレクトリの直下の `main` の package を動かす。`test` は、テストのファイル（`_test.go`）を持つ全ての package を、名前の順に動かす。
- テストは、package ごとに Web Worker と WASM のインスタンスを作り直す。`testing.Main` が `os.Exit` で終わるためである。package ごとに、`go test` と同じ `ok` か `FAIL` の行を足す。
- 終了コードは、正常に終わると 0、コンパイルのエラーとテストの失敗は 1、panic は 2、`os.Exit` は渡した値である。

## Constraints

- インタプリタに渡す symbol は、標準ライブラリだけである。ソースを読むファイルシステムには、訪問者のファイルだけを `src/<モジュールの名前>/` に置く。
- Web Worker は、インタプリタを起動する前に、Web Worker の `fetch` を、同じ origin へのリクエストだけを通すものに差し替える。
- `build` の script は、`go/` を `GOOS=js GOARCH=wasm` でビルドする。WASM はコミットしない。
- WASM は 2 つのファイルに分けて配る。全体が、Cloudflare Workers の静的アセットの 1 ファイルの上限（25 MiB）を超えるためである。ブラウザは、2 つを順につないで、取得しながらコンパイルする。
- Go の `lib/wasm/wasm_exec.js` は `src/worker/vendor/` にコミットする。ビルドの script は、mise で入れた Go のものと中身を比べ、違うときは失敗する。
- React と、workspace のどの package にも dependencies で依存しない。

## Open Questions

- [go-compiler-wasm](adr/go-compiler-wasm.md) はコンパイラとリンカの WASM でビルドすると決めているが、今の実装は Yaegi で動く。実装を ADR に合わせる作業は、まだ決まっていない。
- 同じ origin への `fetch` だけを通す今の実装は、下のルートの ADR とも食い違う。
  - ルートの ADR: [訪問者の Go のプログラムを、別の origin の sandbox の iframe の中の Web Worker で動かし、外への HTTP を送らない](../../docs/adr/go-sandbox-origin.md)
