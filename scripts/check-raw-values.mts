#!/usr/bin/env node
/**
 * 画面とコンポーネントのコードに、色の値とプリミティブトークンの変数の名前が直に書かれていないかを確認する。
 * コピーした後に、TARGETS、EXCLUDES、BASE_PREFIXES を、自分のリポジトリに合わせて書き換える。
 *
 * 使い方: node check-raw-values.mts [--prefix <プリミティブトークンの接頭辞>]... [--exclude <パス>]... [ファイルかディレクトリ]...
 * - 引数のパスを省くと TARGETS を読む。--prefix と --exclude を渡すと、BASE_PREFIXES と EXCLUDES の代わりに使う。
 * - ディレクトリは、EXTENSIONS の拡張子のファイルを再帰で読む。node_modules と、. で始まるディレクトリは読まない。
 *
 * 見つけるもの: 16 進の色（#fff、#ffffff、#ffffff80）、色の関数（rgb()、hsl()、oklch()、color() など）、BASE_PREFIXES で始まる変数の名前。
 * 見つけないもの: 色の名前（red、transparent、currentColor）と、色でない値（文字の大きさ、余白、角丸、影の px と rem）。それらはレビューで見る。
 * - コメント（/* *\/、<!-- -->、CSS 以外の行の // の後）の中は見ない。引用符の中と URL の // と /* はコメントにしない。Issue の番号のような # を色と判定しないためである。
 * - ALLOW_MARK を含む行は見ず、外した行の数を出す。外す理由は、同じ行のコメントに書く。
 * - CSS の id のセレクタと private のフィールドの宣言で 16 進に見える名前（#add、#fade）と、color という名前の関数の呼び出しは、誤って色と判定する。その行は ALLOW_MARK で外す。
 * - 言語の構文は読まず、文字列とコメントの区切りを近似で見分ける。見つからない書き方と、誤って色と判定する書き方がありうる。
 *   - mdx と HTML の本文の「PR #165」のように、16 進に見える番号は色と判定する。その行は ALLOW_MARK で外す。
 *   - JSX の本文の ' （Don't）の後と、正規表現のリテラルの中の ` の後は、文字列の中として読むので、同じ行のコメントの中の色を判定する。
 *
 * 違反の行には、PRINCIPLE_ID（デザインシステムの文書の原則の ID）を出す。
 *
 * 終了コード: 0 は見つからなかった、1 は見つかった、2 はパスが読めないか、引数が正しくない
 */
import { readFileSync, readdirSync, statSync, type Stats } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

/** 画面とコンポーネントのコードの置き場 */
const TARGETS = ["./packages/ui/src", "./apps/web/src", "./apps/playground/src"];
/**
 * 値とプリミティブトークンの名前を持ってよい置き場。
 * トークンの層のファイル、生成物（API のクライアントのように、生成し直して差分を見るもの）、
 * 色の値を並べるトークンのカタログのページ、トークンの対象の外に置くと決めた色の表を並べる。
 * トップの庭の場面の色の表は、トークンの対象の外に置く（packages/ui/DesignDoc.md）。
 */
const EXCLUDES = [
  "./packages/ui/src/tokens",
  "./apps/web/src/features/garden-scene/scene-colors.logic.ts",
  "./apps/web/src/features/garden-scene/scene-colors.logic.test.ts",
];
/** プリミティブトークンの変数の名前の接頭辞 */
const BASE_PREFIXES = ["--fd-primitive-", "--base-", "--app-dark-"];
const EXTENSIONS = [
  ".css",
  ".scss",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".vue",
  ".svelte",
  ".astro",
  ".html",
  ".mdx",
  ".svg",
];
const ALLOW_MARK = "design-system-allow";
/** 違反の行に出す、デザインシステムの文書の原則の ID */
const PRINCIPLE_ID = "COLOR-TOKEN";

const ARGV_START = 2;
const EXIT_FOUND = 1;
const EXIT_ERROR = 2;

type Pattern = Readonly<{ label: string; re: RegExp }>;

/**
 * CLI の起点。対象のファイルを集め、コメントを外した行ごとに色の値とプリミティブトークンの名前を探して標準出力に出す。
 * 読めないパスと引数の誤りは、標準エラーに出して終了コード 2 で終わる。
 */
function main(): void {
  const prefixes: string[] = [];
  const excludes: string[] = [];
  const paths: string[] = [];
  for (let i = ARGV_START; i < process.argv.length; i++) {
    const arg = process.argv[i] ?? "";
    if (arg === "--prefix" || arg === "--exclude") {
      const value = process.argv[++i];
      if (value === undefined || value === "") {
        console.error(`${arg} の次に値が要る`);
        process.exit(EXIT_ERROR);
      }
      (arg === "--prefix" ? prefixes : excludes).push(value);
    } else paths.push(arg);
  }
  const basePrefixes = prefixes.length ? prefixes : BASE_PREFIXES;
  const excluded = (excludes.length ? excludes : EXCLUDES).map((p) => resolve(p));
  const patterns = patternsFor(basePrefixes);

  const files: string[] = [];
  for (const p of paths.length ? paths : TARGETS) collect(p, excluded, files);

  let found = 0;
  let allowed = 0;
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      console.error(`読めない: ${relative(".", file)}\n${errorMessage(error)}`);
      return process.exit(EXIT_ERROR);
    }
    const original = text.split("\n");
    const code = stripComments(text, extname(file) !== ".css").split("\n");
    code.forEach((line, i) => {
      if ((original[i] ?? "").includes(ALLOW_MARK)) {
        allowed++;
        return;
      }
      for (const { label, re } of patterns) {
        for (const m of line.matchAll(re)) {
          found++;
          console.log(`${relative(".", file)}:${i + 1}: ${PRINCIPLE_ID} ${label} ${m[0]}`);
        }
      }
    });
  }

  if (allowed) console.log(`${ALLOW_MARK} で外した行: ${allowed}`);
  if (found) {
    console.log(
      `${found} か所に、色の値かプリミティブトークンの名前がある。セマンティックトークンかテーマ変数の名前に替える`,
    );
    process.exit(EXIT_FOUND);
  }
  console.log(`${files.length} 個のファイルに、色の値とプリミティブトークンの名前はなかった`);
}

/**
 * 探す書き方を組み立てる。
 * 色の値は、直前が英数字、&（文字参照）、.（private のフィールド）なら色にしない。
 * _ はユーティリティのクラスの値の区切り（0_2px_8px_#000、#fff_0%）なので、前後にあっても色にする。
 * 色の関数の名前は、CSS と同じく大文字と小文字を区別しない。色の値と同じく、_ の直後も色にする。
 *
 * @param basePrefixes - プリミティブトークンの変数の名前の接頭辞
 * @returns 違反の行に出す説明と、探す正規表現の組
 */
function patternsFor(basePrefixes: readonly string[]): readonly Pattern[] {
  const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [
    {
      label: "色の値",
      re: /(?<![A-Za-z0-9&.#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![A-Za-z0-9-])/g,
    },
    {
      label: "色の関数",
      re: /(?<![A-Za-z0-9.-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi,
    },
    ...basePrefixes.map((p) => ({
      label: "プリミティブトークンの名前",
      re: new RegExp(`${escape(p)}[\\w-]+`, "g"),
    })),
  ];
}

/**
 * パスの状態を読む。読めないパス（壊れたシンボリックリンクを含む）は、読めなかったファイルを通ったことにしないよう、終了コード 2 で止める。
 *
 * @param p - 絶対パス
 * @returns パスの状態
 */
function statOrExit(p: string): Stats {
  try {
    return statSync(p);
  } catch (error) {
    console.error(`読めない: ${relative(".", p) || p}\n${errorMessage(error)}`);
    return process.exit(EXIT_ERROR);
  }
}

/**
 * 対象のファイルを files に足す。除く置き場の下は読まない。
 *
 * @param p - ファイルかディレクトリのパス
 * @param excluded - 除く置き場の絶対パス
 * @param files - 見つけたファイルの絶対パスを足す先
 */
function collect(p: string, excluded: readonly string[], files: string[]): void {
  const abs = resolve(p);
  if (excluded.some((e) => abs === e || abs.startsWith(e + sep))) return;
  const stat = statOrExit(abs);
  if (stat.isDirectory()) {
    for (const name of readdirSync(abs).sort()) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const child = join(abs, name);
      if (statOrExit(child).isDirectory() || EXTENSIONS.includes(extname(name)))
        collect(child, excluded, files);
    }
  } else files.push(abs);
}

function blank(s: string): string {
  return s.replace(/[^\n]/g, " ");
}

/**
 * 閉じる記号の後ろの位置を返す。閉じていないコメントは、ファイルの終わりまで続く。
 *
 * @param text - ファイルの中身
 * @param marker - 閉じる記号
 * @param from - 探し始める位置
 * @param includeMarker - 閉じる記号の後ろを返すか。偽なら記号の前を返す。行のコメントは改行を残すので偽にする
 * @returns コメントの終わりの位置
 */
function close(text: string, marker: string, from: number, includeMarker = true): number {
  const at = text.indexOf(marker, from);
  if (at === -1) return text.length;
  return includeMarker ? at + marker.length : at;
}

/**
 * コメントを空白に置き換える。改行は残し、行の番号をずらさない。
 * - 引用符の中は文字列なので、コメントの記号があってもそのまま残す。' と " の文字列は行末で閉じたものとして扱う。
 * - テンプレートの文字列の ${ } の中はコードとして読む。入れ子ごとに、${ を開いた時点の { の深さを積む。
 * - テンプレートの文字列には CSS を書くことがある（CSS-in-JS）ので、/* *\/ のコメントを除く。
 *   閉じる *\/ がテンプレートの終わりの ` より後ろにあるなら、コメントではなく文字（image/* など）として残す。
 * - CSS は // をコメントにしない。ほかのファイルでも、行の初め、空白、; { } , ) の直後の // だけをコメントにする。
 *   https:// や url(//cdn...) や src=//cdn... の // は URL の一部なので、コメントにしない。
 *
 * @param text - ファイルの中身
 * @param lineComments - // を行のコメントとして読むか。CSS では偽にする
 * @returns コメントを空白にした中身
 */
function stripComments(text: string, lineComments: boolean): string {
  let out = "";
  let quote: string | null = null;
  const templates: number[] = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (quote) {
      const commentEnd =
        quote === "`" && text.startsWith("/*", i) ? text.indexOf("*/", i + "/*".length) : -1;
      if (commentEnd !== -1 && !text.slice(i, commentEnd).includes("`")) {
        const end = commentEnd + "*/".length;
        out += blank(text.slice(i, end));
        i = end - 1;
        continue;
      }
      if (quote === "`" && text.startsWith("${", i)) {
        out += "${";
        i++;
        templates.push(depth);
        depth = 0;
        quote = null;
        continue;
      }
      if (c === "\\" && text[i + 1] !== "\n") {
        out += c + (text[i + 1] ?? "");
        i++;
        continue;
      }
      out += c;
      if (c === quote || (c === "\n" && quote !== "`")) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      out += c;
      continue;
    }
    if (c === "{") depth++;
    if (c === "}" && templates.length) {
      if (depth === 0) {
        depth = templates.pop() ?? 0;
        quote = "`";
        out += c;
        continue;
      }
      depth--;
    }
    let end = -1;
    if (text.startsWith("/*", i)) end = close(text, "*/", i + "/*".length);
    else if (text.startsWith("<!--", i)) end = close(text, "-->", i + "<!--".length);
    else if (
      lineComments &&
      text.startsWith("//", i) &&
      (i === 0 || /[\s;{},)]/.test(text[i - 1] ?? ""))
    )
      end = close(text, "\n", i + "//".length, false);
    else {
      out += c;
      continue;
    }
    out += blank(text.slice(i, end));
    i = end - 1;
  }
  return out;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

main();
