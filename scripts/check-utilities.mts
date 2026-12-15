#!/usr/bin/env node
/**
 * 画面とコンポーネントのコードに、DESIGN.md の「画面を作るときの原則」に反するユーティリティのクラスが書かれていないかを確認する。
 * 色の値とプリミティブトークンの名前は check-raw-values.mts が見る。
 * コピーした後に、TARGETS、EXCLUDES、RULES を、自分のリポジトリとデザインシステムの文書に合わせて書き換える。
 *
 * 使い方: node check-utilities.mts [--doc <デザインシステムの DESIGN.md>] [ファイルかディレクトリ]...
 * - --doc を渡すと、コードを読む前に、RULES の各 id が文書の中にコードスパン（`TEXT-MIN-SIZE`）で出るかを見る。出ない id があれば、id を出して終了コード 2 で止める。
 *   - 原則を消すか改名して文書のどこからも ID が消えたのに、RULES が古い ID のまま残るのを見つけるためである。ID が文書の 1 か所（表など）に残っていれば通る。
 *   - 文書の表の形は読まない。逆向き（文書がこのチェックで見ると書いた原則が RULES に無い）は見ない。
 * - 引数のパスを省くと TARGETS を読む。ディレクトリは、EXTENSIONS の拡張子のファイルを再帰で読む。node_modules と、. で始まるディレクトリは読まない。
 *
 * クラスの名前は、変種を : でつなぎ（focus-visible:ring-2）、任意値を [ ] か ( ) で書く（p-[13px]、gap-(--gap)）形として読む。
 * - 空白と引用符で区切り、[ ] と ( ) の外では波括弧、カンマ、セミコロン、=、<、> でも区切った語を、クラスの名前として読む。コメントの中の語も読む。
 * - 言語の構文は読まず、語の区切りを近似で見分ける。
 *
 * 見つけないもの: クラスの名前を文字列の連結で組み立てた書き方と、任意の変種の中に引用符を書いた書き方（[&[data-state='open']]:text-xs）。それらはレビューで見る。
 * - 引用符は、配列（["text-xs"]）と関数の引数（cn("text-xs")）の区切りと見分けられないので、いつでも区切りにする。
 * - ALLOW_MARK を含む行は見ず、外した行の数を出す。外す理由は、同じ行のコメントに書く。
 *
 * 違反の行には、RULES の id（デザインシステムの文書の原則の ID）を出す。
 *
 * 終了コード: 0 は見つからなかった、1 は見つかった、2 はパスが読めないか、引数が正しくないか、RULES の id が文書に無い
 */
import { readFileSync, readdirSync, statSync, type Stats } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

/** 画面とコンポーネントのコードの置き場 */
const TARGETS = ["./packages/ui/src", "./apps/web/src", "./apps/playground/src"];
/** トークンの層のファイルと生成物のように、原則の外にある置き場 */
const EXCLUDES = ["./packages/ui/src/tokens"];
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
];
const ALLOW_MARK = "design-system-allow";

const ARGV_START = 2;
const EXIT_FOUND = 1;
const EXIT_ERROR = 2;

/**
 * 見つけるユーティリティの規則。
 * id はデザインシステムの文書の原則の ID、label は違反の行に出す説明。
 * test は、変種の配列（focus-visible:ring-2 なら ["focus-visible"]）、変種を除いたユーティリティ（ring-2）、絶対パスを受け取る。
 */
type Rule = Readonly<{
  id: string;
  label: string;
  test: (variants: readonly string[], utility: string, file: string) => boolean;
}>;

/** PLAYGROUND-ONLY の名前を使ってよい置き場。コードを動かす画面と、そのコンポーネント */
const PLAYGROUND_PATHS = [
  "./apps/playground/src",
  "./packages/ui/src/screens",
  ...[
    "ToolPane",
    "PaneTabs",
    "FileDrawer",
    "EditorFrame",
    "TerminalFrame",
    "PreviewFrame",
    "FileTree",
    "ConsoleEntryList",
    "HttpExchangeList",
    "TerminalKeyBar",
  ].map((c) => `./packages/ui/src/case/${c}`),
  ...[
    "Button",
    "IconButton",
    "TextField",
    "TreeView",
    "Disclosure",
    "Tabs",
    "ActionMenu",
    "SplitPane",
    "PageLoading",
    "Select",
    "StatusBadge",
  ].map((c) => `./packages/ui/src/base/${c}`),
].map((p) => resolve(p));

const SPACING = "-?(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy])";
/**
 * 規則の一覧。
 * - `TEXT-MIN-SIZE`: text-sm/6 のように / の後に行高を付けた書き方も見る。text-smoke のような色の名前は見ない。
 *   任意値は、数字で始まる値と、length: で文字の大きさと示した値（calc() と var() を含む）を見る。text-[var(--x)] は色の任意値にもなるので見ない。
 * - `MOTION-TOKEN`: アニメーションの任意値はテーマ変数を通らないので、動きを減らす設定でテーマ変数を置き換える止め方では止まらない。
 *   緩急の任意値は止め方に関わらないが、色の値と同じく、トークンを通らない値として見る。
 *   duration-* と delay-* は、テーマ変数の名前空間が無く、トークンを任意値の var() で指すほかないので見ない。
 *   transition-[...] は、遷移の対象を選ぶ書き方で、止め方が transition-property を透明度に絞るので見ない。
 * - `PLAYGROUND-ONLY`: apps/playground/adr/narrow-layout.md と apps/playground/adr/flush-panes.md で、コードを動かす画面だけに置いた名前。packages/ui の Base は density が compact のときだけ使う。
 * - `BODY-WIDTH`: Tailwind の max-w-prose はテーマ変数を読まず、65ch に固定されている。
 */
const RULES: readonly Rule[] = [
  {
    id: "TEXT-MIN-SIZE",
    label: "14px より小さい文字か、文字の大きさの任意値",
    test: (_variants, utility) =>
      /^text-(?:(?:xs|sm)(?:\/|$)|\[(?:length:|[\d.])|\(length:)/.test(utility),
  },
  {
    id: "FOCUS-ONE",
    label: "フォーカスのユーティリティ以外のフォーカスの表示",
    test: (variants, utility) =>
      variants.some((v) => v.includes("focus")) &&
      /^(?:ring|outline|border|shadow)(?:-|$)/.test(utility),
  },
  {
    id: "SPACING-SCALE",
    label: "余白の任意値",
    test: (_variants, utility) => new RegExp(`^${SPACING}-[[(]`).test(utility),
  },
  {
    id: "MOTION-TOKEN",
    label: "アニメーションか緩急の任意値",
    test: (_variants, utility) => /^(?:animate|ease)-[[(]/.test(utility),
  },
  {
    id: "PLAYGROUND-ONLY",
    label: "コードを動かす画面の外での、コードを動かす画面だけの面、角丸、高さの条件",
    test: (variants, utility, file) =>
      !PLAYGROUND_PATHS.some((p) => file === p || file.startsWith(p + sep)) &&
      (variants.includes("short") ||
        /(?:^|-)surface-(?:ground|pane(?:-subtle)?)(?:\/\d+)?$/.test(utility) ||
        /^rounded(?:-[a-z]{1,2})?-control-compact$/.test(utility)),
  },
  {
    id: "BODY-WIDTH",
    label: "書体の「0」の幅で変わる文字の列の幅（max-w-prose）",
    test: (_variants, utility) => utility === "max-w-prose",
  },
];

/**
 * CLI の起点。--doc の文書に RULES の id があるかを見てから、対象のファイルの行ごとに規則に反するユーティリティを探して標準出力に出す。
 * 読めないパス、引数の誤り、文書に無い id は、標準エラーに出して終了コード 2 で終わる。
 */
function main(): void {
  const excluded = EXCLUDES.map((p) => resolve(p));
  let doc: string | undefined;
  const paths: string[] = [];
  for (let i = ARGV_START; i < process.argv.length; i++) {
    const arg = process.argv[i] ?? "";
    if (arg === "--doc") {
      doc = process.argv[++i];
      if (doc === undefined || doc === "") {
        console.error(`${arg} の次に値が要る`);
        process.exit(EXIT_ERROR);
      }
    } else paths.push(arg);
  }

  if (doc !== undefined) checkDoc(doc);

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
    text.split("\n").forEach((line, i) => {
      if (line.includes(ALLOW_MARK)) {
        allowed++;
        return;
      }
      for (const token of tokenize(line)) {
        const parts = splitVariants(token);
        const utility = withoutImportant(parts.pop() ?? "");
        for (const { id, label, test } of RULES) {
          if (!test(parts, utility, file)) continue;
          found++;
          console.log(`${relative(".", file)}:${i + 1}: ${id} ${label} ${token}`);
        }
      }
    });
  }

  if (allowed) console.log(`${ALLOW_MARK} で外した行: ${allowed}`);
  if (found) {
    console.log(
      `${found} か所に、画面を作るときの原則に反するユーティリティがある。デザインシステムの文書の、行の ID の原則に沿って直す`,
    );
    process.exit(EXIT_FOUND);
  }
  console.log(
    `${files.length} 個のファイルに、画面を作るときの原則に反するユーティリティはなかった`,
  );
}

/**
 * RULES の各 id が、文書の中にコードスパンで出るかを見る。読めないか、出ない id があれば、標準エラーに出して終了コード 2 で終わる。
 *
 * @param doc - デザインシステムの文書のパス
 */
function checkDoc(doc: string): void {
  let text: string;
  try {
    text = readFileSync(resolve(doc), "utf8");
  } catch (error) {
    console.error(`読めない: ${doc}\n${errorMessage(error)}`);
    return process.exit(EXIT_ERROR);
  }
  const missing = RULES.map((r) => r.id).filter((id) => !text.includes(`\`${id}\``));
  if (missing.length) {
    for (const id of missing) console.error(`文書に無い原則の ID: ${id}（${doc}）`);
    console.error(
      "RULES の id を、デザインシステムの文書の原則の ID に合わせる。原則を消したなら、RULES の規則も消す",
    );
    process.exit(EXIT_ERROR);
  }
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

/**
 * 行を、クラスの名前の候補の語に分ける。
 * - 任意値は空白を含まないので、空白と引用符はいつでも区切りにする。関数の呼び出し（cn("text-xs", x)）の ( の後ろを 1 語にまとめないためである。
 * - [ ] と ( ) の中のカンマと =（has-[:is(:focus,:focus-visible)]:、[&[data-state=open]]:）は区切りにしない。
 * - = と < と > は、属性の値の前と後（class:text-xs={small}、<p class=text-xs>）で区切るために足す。
 *
 * @param line - ファイルの 1 行
 * @returns 語の並び
 */
function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let current = "";
  const flush = (): void => {
    if (current) tokens.push(current);
    current = "";
    depth = 0;
  };
  for (const c of line) {
    if (/[\s"'`]/.test(c) || (depth === 0 && /[{},;=<>]/.test(c))) {
      flush();
      continue;
    }
    if (c === "[" || c === "(") depth++;
    else if ((c === "]" || c === ")") && depth > 0) depth--;
    current += c;
  }
  flush();
  return tokens;
}

/**
 * クラスの名前を、: で変種とユーティリティに分ける。任意値の [ ] と ( ) の中の :（has-[:focus-visible]:、text-[length:12px]、text-(length:--x)）では分けない。
 *
 * @param token - クラスの名前
 * @returns 変種を前に、ユーティリティを最後に並べた配列
 */
function splitVariants(token: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) {
      parts.push(token.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(token.slice(start));
  return parts;
}

/**
 * 重要度の記号を外す。末尾の ! は重要度の記号（text-xs!）、先頭の ! は古い書き方（!text-xs）である。
 *
 * @param utility - 変種を除いたユーティリティ
 * @returns 記号を外したユーティリティ
 */
function withoutImportant(utility: string): string {
  return utility.replace(/^!|!$/g, "");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

main();
