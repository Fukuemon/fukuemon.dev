#!/usr/bin/env node
/**
 * プリミティブトークンとセマンティックトークンの CSS を 1 つのファイルにまとめ、静的なファイル（画面仕様書のモック、文書のサイト）が読むトークンの CSS を作る。
 * 静的な HTML はパッケージの CSS を import で読めないので、@import の行を外して中身を並べる。コメントは残す。外部の URL の @import を外したときは標準エラーに出す。
 *
 * 使い方: node <スクリプトの置き場>/build-static-tokens.mts [--check] [--resolve-from <ディレクトリ>] --out <書き出すパス> <CSS のファイルかパッケージのパス>...
 * - プリミティブトークンを先に、セマンティックトークンを後に並べる。パッケージのパス（`@scope/name/dist/tokens.css` の形）は、カレントディレクトリの package.json から解決する
 * - --resolve-from は、パッケージのパスを解決する package.json のディレクトリ。モノレポで、パッケージが下の階層のワークスペース（`packages/ui` など）の依存にだけあるときに渡す
 * - --check は書き出さず、書き出すはずの中身と今のファイルを比べる。CI で生成物のずれを見つけるのに使う
 * - 生成物の先頭のコメントには、実行したときのスクリプトのパスと引数を、カレントディレクトリからの相対で書く。同じディレクトリで実行すれば作り直せる
 *
 * 終了コード: 0 は書き出した（--check では一致した）、1 は --check で食い違うかファイルがない、2 は引数の誤りか CSS が読めない、@import が残る
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const ARGV_START = 2;
const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
/** コメントで区切った CSS の配列で、コメントの外と中が交互に並ぶ周期。split の正規表現が区切りを 1 つ捕まえるので、奇数の添字がコメントになる */
const SEGMENT_PERIOD = 2;

/**
 * CLI の起点。引数を読み、元の CSS を並べた中身を書き出すか、--check で今のファイルと比べる。
 * 失敗したときは、標準エラーに出して終了コードで終わる。
 */
function main(): void {
  const { check, out, resolveFrom, sources } = readArgs(process.argv.slice(ARGV_START));
  const parts = sources.map((source) => withoutImports(source, readSource(source, resolveFrom)));
  const header = `/*
 * 生成物。手で直さない。次のコマンドで作り直す。
 * ${commandLine(out, resolveFrom, sources)}
 */
`;
  const body = `${header}\n${parts.join("\n\n")}\n`;
  const target = resolve(out);
  if (check) {
    if (!existsSync(target)) {
      console.error(`${out} がない。--check を外して作る`);
      process.exit(EXIT_DIFFERENT);
    }
    if (readFileSync(target, "utf8") !== body) {
      console.error(`${out} が元の CSS と食い違う。--check を外して作り直し、一緒にコミットする`);
      process.exit(EXIT_DIFFERENT);
    }
    console.log(`${out} は元の CSS と一致する`);
  } else {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
    console.log(`書き出した: ${relative(process.cwd(), target)}`);
  }
}

type Args = Readonly<{
  check: boolean;
  out: string;
  resolveFrom: string;
  sources: readonly string[];
}>;

/**
 * 引数を読む。誤りがあれば、標準エラーに出して終了コード 2 で終わる。
 *
 * @param argv - スクリプトの後ろの引数
 * @returns --check の有無、書き出すパス、パッケージのパスを解決するディレクトリ（省けば空）、元の CSS のパス
 */
function readArgs(argv: readonly string[]): Args {
  let check = false;
  let out = "";
  let resolveFrom = "";
  const sources: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--check") check = true;
    else if (arg === "--out") {
      out = argv[++i] ?? "";
      if (out.startsWith("--")) fail(`--out の次には書き出すパスを書く: ${out}`);
    } else if (arg === "--resolve-from") {
      resolveFrom = argv[++i] ?? "";
      if (!resolveFrom || resolveFrom.startsWith("--"))
        fail(`--resolve-from の次には package.json のあるディレクトリを書く: ${resolveFrom}`);
    } else if (arg.startsWith("--")) fail(`知らない引数: ${arg}`);
    else sources.push(arg);
  }
  if (!out || !sources.length) fail("--out <書き出すパス> と、元の CSS を 1 つ以上渡す");
  return { check, out, resolveFrom, sources };
}

/**
 * 元の CSS を読む。読めなければ、標準エラーに出して終了コード 2 で終わる。
 *
 * @param source - CSS のファイルかパッケージのパス
 * @param resolveFrom - パッケージのパスを解決する package.json のディレクトリ。空ならカレントディレクトリ
 * @returns CSS の中身
 */
function readSource(source: string, resolveFrom: string): string {
  try {
    return readFileSync(locate(source, resolveFrom), "utf8");
  } catch (error) {
    return fail(`読めない: ${source}\n${errorMessage(error)}`);
  }
}

/**
 * 元の CSS から、手前の層の CSS を読む @import の行を外す。中身は sources の順に並べるので、行ごと外してよい。
 * コメント（ライセンスの /*! を含む）は残し、コメントの中の @import を文と取り違えないよう、コメントの外だけを見る。
 * 外部の URL の @import を外したときは標準エラーに出し、行の途中に @import が残れば終了コード 2 で終わる。
 *
 * @param source - 標準エラーに出す、元の CSS のパス
 * @param css - 元の CSS の中身
 * @returns @import の行を外し、前後の空白を除いた CSS
 */
function withoutImports(source: string, css: string): string {
  const stripped = css
    .split(/(\/\*[\s\S]*?\*\/)/)
    .map((part, i) =>
      i % SEGMENT_PERIOD
        ? part
        : part.replace(/^[ \t]*@import ([^;]+);[ \t]*\r?\n?/gm, (_: string, target: string) => {
            if (/url\(|:\/\//.test(target))
              console.error(`外部の URL の @import を外した: ${source}: ${target.trim()}`);
            return "";
          }),
    )
    .join("")
    .trim();
  if (/@import/.test(stripped.replace(/\/\*[\s\S]*?\*\//g, "")))
    fail(`@import が行の途中に残る: ${source}。静的なファイルは読めないので、元の CSS を直す`);
  return stripped;
}

/**
 * 生成物の先頭のコメントに書く、作り直すためのコマンドを組み立てる。
 * 元の CSS のパスは、書き方（./ の有無）で --check が食い違わないよう、正規化して書く。
 *
 * @param out - 書き出すパス
 * @param resolveFrom - パッケージのパスを解決する package.json のディレクトリ。空なら書かない
 * @param sources - 元の CSS のパス
 * @returns カレントディレクトリからの相対で書いたコマンド
 */
function commandLine(out: string, resolveFrom: string, sources: readonly string[]): string {
  const normalize = (p: string): string =>
    isAbsolute(p) || p.startsWith(".") ? `./${relative(process.cwd(), resolve(p))}` : p;
  const fromCwd = (p: string): string => relative(process.cwd(), resolve(p)) || ".";
  return [
    "node",
    fromCwd(process.argv[1] ?? ""),
    ...(resolveFrom ? ["--resolve-from", fromCwd(resolveFrom)] : []),
    "--out",
    fromCwd(out),
    ...sources.map(normalize),
  ].join(" ");
}

function locate(source: string, resolveFrom: string): string {
  if (isAbsolute(source) || source.startsWith(".")) return resolve(source);
  return createRequire(join(resolve(resolveFrom || "."), "package.json")).resolve(source);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fail(message: string): never {
  console.error(message);
  return process.exit(EXIT_ERROR);
}

main();
