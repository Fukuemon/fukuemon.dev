# materials

プレイグラウンドの教材のソースコードを、そのまま実行できるファイルとして管理するディレクトリ。  
教材は `materials/samples/<サンプルの ID>/` に置く。  
含まれるサンプルは `hono`（`materials/samples/hono/`）だけである。

`materials/` は pnpm の workspace（`pnpm-workspace.yaml`）に含めない。  
各サンプルの依存パッケージは、サンプルごとのディレクトリで `npm ci` を実行してインストールする。

## サンプルの構成

サンプルのディレクトリには次のファイルとディレクトリを置く。

- `playground.json`: プレイグラウンドの起動設定（`tool`、`open`、`start`）
- `package.json`: サンプルが使う依存パッケージとスクリプト
- `package-lock.json`: `npm ci` と実行環境イメージが使う依存のロックファイル
- `src/`: 訪問者に渡すソースコードとテスト（`*.test.ts`）

## 訪問者に渡さないファイル

プレイグラウンドのビルド時に、`apps/playground/src/domain/samples/` の定義がサンプルのディレクトリからファイルを読み込む。  
訪問者に渡さないのは次のファイルとディレクトリだけである。

- `playground.json`
- `source.json`
- `*.test.*`
- `node_modules/`

訪問者に渡さない対象を除き、ディレクトリに置いたファイルはすべて訪問者に渡る。  
ドットで始まるファイルはビルド時の glob（`import.meta.glob`）に一致せず訪問者に渡らないため、`apps/playground/src/domain/samples/hono.test.ts` のテストが失敗する。  
サンプルのディレクトリにはドットで始まるファイルを置かない。

## サンプルを追加する

`materials/samples/<サンプルの ID>/` にファイル一式を置いた後、次の箇所に追加する。

- `apps/playground/src/domain/samples/`: サンプルを読み込む定義ファイルと `samples.ts` への登録
- `apps/playground/src/domain/samples/sample-ids.ts`: Node のサンプル ID の一覧
- `apps/web/src/features/playground-catalog/PlaygroundList.astro` の `samples`: サイトの一覧ページに表示する名前、URL、説明、技術
  - `samples.ts` の `SAMPLES` と同じ順に追加する
- `apps/playground/src/domain/samples/samples.test.ts`: `sampleUrl` と `SAMPLE_OPTIONS` の期待値
  - `samples.ts` の `SAMPLES` と同じ順に追加する
- ルートの `package.json` の `check:materials`: 依存パッケージのインストールとテスト実行のコマンド
- `materials/tsconfig.json` の `include`: 型検査の対象にする TypeScript ファイルのパターン

## 検査とサーバーの起動

リポジトリのルートで次を実行すると、依存パッケージのインストール、教材の型検査、教材のテストをまとめて実行できる。  
このコマンドは `pnpm run check` と CI にも含まれる。  
訪問者に渡すファイルの中身と保存キーの後ろの部分（`storageScope`）は、`check:materials` ではなく `apps/playground/src/domain/samples/hono.test.ts` で確認する。

```sh
pnpm run check:materials
```

`check:materials` は次の順で実行する。

- `npm ci --prefix materials/samples/hono`: サンプルの依存パッケージをインストールする
- `tsc --noEmit -p materials/tsconfig.json`: TypeScript ファイルを型検査する
- `node --test "materials/samples/hono/src/**/*.test.ts"`: `node --test` でサンプルのテストを実行する

型検査（`materials/tsconfig.json`）は `strict` を `true` にして TypeScript を検査する。  
型検査では `allowImportingTsExtensions`、`erasableSyntaxOnly`、`verbatimModuleSyntax` も `true` にする。  
実行環境の Node.js は型を取り除くだけで実行するため、`enum` などの型の除去だけでは動かない構文を使わない。  
相対 import には `.ts` を書き、型だけの import は `import type` にする。  
型の除去だけでは動かない `enum` などの構文は `check:materials` が失敗にする。  
サンプルのテストは Node.js 組み込みの `node:test` で書き、`node --test` で実行する。

ローカル環境でサンプルのサーバーを起動するときは、サンプルのディレクトリで依存パッケージをインストールして `npm run dev` を実行する。

```sh
cd materials/samples/hono
npm ci
npm run dev
```

Hono のサンプルでは `http://localhost:3000` でサーバーが待ち受ける。
