#!/usr/bin/env node
/**
 * トークンの JSON（DTCG の形）から、CSS のカスタムプロパティを 1 つのファイルに作る。JSON を正本にするプロダクトが使う。
 * Style Dictionary 5 の `css/variables` を使い、`:root` に宣言を並べる。先に `pnpm add -D style-dictionary@5` のように、リポジトリへ Style Dictionary を入れる。
 *
 * 使い方: node <スクリプトの置き場>/build-tokens-css.mts [--check] --out <書き出すパス> <JSON のパス>...
 * - JSON は渡した順に読む。最上位のグループ名が変数の名前の先頭になる。`base` は `--base-…`（プリミティブトークン）、`app` は `--app-color-…` のように `--app-…`（セマンティックトークン）になる。
 *   `check-contrast.mts` の PREFIX と `check-raw-values.mts` の BASE_PREFIXES は、この名前に合わせる
 * - 値が `{base.color.blue.500}` の形の参照は、`var(--base-color-blue-500)` で出す。値を展開しないので、セマンティックトークンがプリミティブトークンを指す構造が CSS に残る
 * - 色は、sRGB で透明度がなければ 16 進（#rrggbb）で出す。`check-contrast.mts` が読めるのは 16 進だけである
 * - --check は書き出さず、書き出すはずの中身と今のファイルを比べる。CI で生成物のずれを見つけるのに使う
 * - 生成物の先頭のコメントには、実行したときのスクリプトのパスと引数を、カレントディレクトリからの相対で書く。同じディレクトリで実行すれば作り直せる
 *
 * トークンの書き方:
 * - 文字は合成トークン（`$type: "typography"`）にしない。`fontSize`、`fontWeight`、`lineHeight`、`letterSpacing` を別のトークン（例: `app.text.body-size`）で持つ。
 *   合成トークンは shorthand に入らない属性（`letterSpacing`）が CSS から落ちるので、見つけたら終了コード 2 で止める
 * - すべてのトークンに `$type` が要る。グループに書けば継げる。無ければ、値が `[object Object]` などで出るので、見つけたら終了コード 2 で止める
 * - 出典は `$extensions` に置く。CSS には出ない。`$description` は CSS のコメントとして出るので、出典には使わない
 * - 同じ名前のトークンの衝突（2 つの JSON に同じトークン、`y-z` と `y.z` の同じ変数名）と、参照の誤りは、終了コード 2 で止める
 *
 * 出さないもの:
 * - 透明度のある色は `rgba()` で出る。`check-contrast.mts` はこの値を色に解決できないので、コントラストの組に入れない
 * - sRGB でない色空間（display-p3 など）は、sRGB の 16 進へ範囲を丸めて出る。広い色域を保てない
 * - ダークモードなど、`:root` 以外のブロックは作らない
 *
 * 終了コード: 0 は書き出した（--check では一致した）、1 は --check で食い違うかファイルがない、2 は引数の誤りか JSON が読めない、参照が解決できない、トークンの衝突、`$type` が無いか合成トークンがある
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import StyleDictionary from "style-dictionary";

const ARGV_START = 2;
const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
const PLATFORM = "css";

/**
 * CLI の起点。引数を読み、JSON から作った CSS を書き出すか、--check で今のファイルと比べる。
 * 失敗したときは、標準エラーに出して終了コードで終わる。
 */
async function main(): Promise<void> {
  const { check, out, sources } = readArgs(process.argv.slice(ARGV_START));
  const body = await render(out, sources);
  const target = resolve(out);
  if (check) {
    if (!existsSync(target)) {
      console.error(`${out} がない。--check を外して作る`);
      process.exit(EXIT_DIFFERENT);
    }
    if (readFileSync(target, "utf8") !== body) {
      console.error(`${out} が JSON と食い違う。--check を外して作り直し、一緒にコミットする`);
      process.exit(EXIT_DIFFERENT);
    }
    console.log(`${out} は JSON と一致する`);
  } else {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
    console.log(`書き出した: ${relative(process.cwd(), target)}`);
  }
}

type Args = Readonly<{ check: boolean; out: string; sources: readonly string[] }>;

/**
 * 引数を読む。誤りがあれば、標準エラーに出して終了コード 2 で終わる。
 *
 * @param argv - スクリプトの後ろの引数
 * @returns --check の有無、書き出すパス、元の JSON のパス
 */
function readArgs(argv: readonly string[]): Args {
  let check = false;
  let out = "";
  const sources: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--check") check = true;
    else if (arg === "--out") {
      out = argv[++i] ?? "";
      if (!out || out.startsWith("--")) fail(`--out の次には書き出すパスを書く: ${out}`);
    } else if (arg.startsWith("--")) fail(`知らない引数: ${arg}`);
    else sources.push(arg);
  }
  if (!out || !sources.length) fail("--out <書き出すパス> と、元の JSON を 1 つ以上渡す");
  return { check, out, sources };
}

/**
 * JSON を Style Dictionary に読ませ、書き出すはずの CSS の中身を作る。ファイルは書かない。
 * Style Dictionary は、無いパスを黙って読み飛ばし、JSON の誤りと参照の誤りを例外にする。無いパスは先に見つけ、例外は終了コード 2 に直す。
 *
 * @param out - 書き出すパス。先頭のコメントに書くコマンドに使う
 * @param sources - 元の JSON のパス
 * @returns 先頭のコメントを付けた CSS の中身
 */
async function render(out: string, sources: readonly string[]): Promise<string> {
  for (const source of sources) if (!existsSync(source)) fail(`読めない: ${source}`);
  const header = ["生成物。手で直さない。次のコマンドで作り直す。", commandLine(out, sources)];
  try {
    // constraint: init: false で作り、init() を try の中で待つ。コンストラクタに初期化を任せると、JSON の誤りが捕まえられない拒否になり、終了コード 1 で落ちる。確認: 2026-12-17、Style Dictionary 5.8.1 に壊れた JSON を渡して実行
    const dictionary = new StyleDictionary(
      {
        source: sources.map((source) => resolve(source)),
        // constraint: warnings: "error" で、トークンの衝突と参照の誤りを例外にする。verbose でないと、衝突したトークンと参照の元と先の名前が出ない。確認: 2026-12-17、Style Dictionary 5.8.1
        log: { verbosity: "verbose", warnings: "error" },
        platforms: {
          [PLATFORM]: {
            transformGroup: "css",
            files: [
              {
                destination: basename(out),
                format: "css/variables",
                options: { outputReferences: true, fileHeader: () => header },
              },
            ],
          },
        },
      },
      { init: false },
    );
    await dictionary.init();
    const problems = tokenProblems(dictionary.allTokens);
    if (problems.length) return fail(`トークンの書き方の誤り\n${problems.join("\n")}`);
    const [file] = await dictionary.formatPlatform(PLATFORM);
    if (!file) return fail("CSS を作れなかった");
    return String(file.output);
  } catch (error) {
    return fail(
      `JSON から CSS を作れなかった\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * CSS にしたときに値が壊れるトークンを探す。`$type` が無いトークンと、合成トークン（typography）である。
 *
 * @param tokens - 変換する前のトークン。`key` は `{base.color.x}` の形、`$type` はグループから継いだ値
 * @returns 誤りごとの 1 行。誤りが無ければ空
 */
function tokenProblems(tokens: readonly { key?: string; $type?: string }[]): string[] {
  const problems: string[] = [];
  for (const token of tokens) {
    const name = token.key ?? "（名前不明）";
    if (!token.$type) problems.push(`${name} に $type が無い。トークンか、グループに $type を書く`);
    else if (token.$type === "typography") {
      problems.push(
        `${name} は合成トークン（typography）。fontSize、fontWeight、lineHeight、letterSpacing を別のトークンで持つ`,
      );
    }
  }
  return problems;
}

/**
 * 生成物の先頭のコメントに書く、作り直すためのコマンドを組み立てる。
 * 元の JSON のパスは、書き方（./ の有無、絶対パス）で --check が食い違わないよう、すべて `./` で始まる、カレントディレクトリからの相対で書く。
 *
 * @param out - 書き出すパス
 * @param sources - 元の JSON のパス
 * @returns カレントディレクトリからの相対で書いたコマンド
 */
function commandLine(out: string, sources: readonly string[]): string {
  const fromCwd = (p: string): string => relative(process.cwd(), resolve(p)) || ".";
  return [
    "node",
    fromCwd(process.argv[1] ?? ""),
    "--out",
    fromCwd(out),
    ...sources.map((p) => `./${fromCwd(p)}`),
  ].join(" ");
}

function fail(message: string): never {
  console.error(message);
  return process.exit(EXIT_ERROR);
}

await main();
