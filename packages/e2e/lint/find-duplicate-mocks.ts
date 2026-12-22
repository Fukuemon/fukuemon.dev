/**
 * 同じ名前のモックの関数が、2 本以上の spec に定義されていれば失敗するスクリプト。
 * ESLint の規則はファイルを 1 つずつ見るので、ファイルをまたぐ重なりはこのスクリプトで確認する。
 *
 * モックの関数は、spec の最上位に定義した関数のうち、本体で `route` か `routeFromHAR` を呼ぶものである。
 * 同じ spec の最上位のモックの関数を呼ぶ関数と、`--mock-function` で渡した関数を呼ぶ関数も、モックの関数として扱う。
 * 画面の操作だけの関数は、同じ名前で 2 本の spec にあっても止めない。モックを張ってから画面を操作する関数は、モックの関数として止める。
 * `specs/<dir>/steps.ts` は読まない。`steps.ts` でモックを張らないことは、ESLint の規則(e2e-authoring-rule)の `steps.ts` の `route` の確認に任せる。
 *
 * spec は、`typescript` のパッケージを使わずに読む。`typescript` の 7 は従来の API(`ts.createSourceFile` など)を持たないので、
 * プロダクトが入れている `typescript` のバージョンに依らずに動かすためである。
 * 型は、Node.js の `stripTypeScriptTypes`(`node:module`)で空白に置き換えて外す。残った JavaScript を、このファイルの字句の解析で読む。
 * 字句の解析が見るのは、最上位の関数の定義と、その本体の関数の呼び出しだけである。
 * 型を外せない構文(`enum`、値を持つ `namespace`、コンストラクタの引数のプロパティ、`<T>expr` の型の表明)と、構文の誤りと、括弧の対応が崩れた spec は、読めない spec として終了コード 2 で止める。
 * スクリプトは TypeScript のまま実行するので、型を外して実行できる Node.js 22.18 以上が要る。
 *
 * @example
 * ```sh
 * node eslint/find-duplicate-mocks.ts --tests-dir tests --mock-function mockApi
 * ```
 */
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** 確認する spec の 1 本。`file` は出力に出すパスである */
export type SpecSource = { file: string; text: string };

/** 2 本以上の spec に定義された、同じ名前のモックの関数 */
export type DuplicateMock = { name: string; files: string[] };

/** 読めなかった spec と、その理由。理由には行の番号を入れる */
export class UnreadableSpecError extends Error {
  /** 読めなかった spec のパス */
  readonly file: string;

  /**
   * @param file - 読めなかった spec のパス
   * @param reason - 読めなかった理由
   */
  constructor(file: string, reason: string) {
    super(`${file}: ${reason}`);
    this.file = file;
  }
}

/** 呼ぶとモックを張る Playwright の関数。e2e-authoring-rule が結合 E2E の spec で止めるものと同じ */
const ROUTE_CALLS = new Set(["route", "routeFromHAR"]);

/** spec のファイルの名前の末尾。e2e-authoring-rule が spec と判定するものと同じ */
const SPEC_SUFFIX = ".e2e.ts";

/**
 * 字句の 1 つ。`name` は識別子と予約語、`literal` は文字列、テンプレートの文字の部分、数値、正規表現である。
 * `lineBreakBefore` は、前の字句との間に改行があるかを表す。セミコロンを省いた文の終わりを見分けるのに使う。
 * `regexAfter` は、閉じ括弧の直後の `/` を正規表現の始まりとして読むかを表す。`if (x)` の `)` とブロックの `}` で true にする。
 */
type Token = {
  kind: "name" | "punct" | "literal";
  text: string;
  lineBreakBefore: boolean;
  regexAfter?: boolean | undefined;
};

/** 2 文字以上の記号。長いものから順に照らす */
const MULTI_CHAR_PUNCTUATORS = [
  ">>>=",
  "...",
  "===",
  "!==",
  "**=",
  "&&=",
  "||=",
  "??=",
  "<<=",
  ">>=",
  ">>>",
  "=>",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "??",
  "?.",
  "++",
  "--",
  "**",
  "<<",
  ">>",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
];

/** 直後の `/` を正規表現の始まりとして読む予約語 */
const KEYWORDS_BEFORE_EXPRESSION = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "await",
  "yield",
]);

/** 直後の `( )` が式ではなく条件になる予約語。`)` の後の `/` は正規表現の始まりである */
const KEYWORDS_BEFORE_CONDITION = new Set(["if", "while", "for", "with"]);

/** 直後の `{` を、オブジェクトではなくブロックとして読む字句 */
const TOKENS_BEFORE_BLOCK = new Set([")", "=>", ";", "{", "}", "else", "try", "finally", "do"]);

/** 直後に `(` があっても、関数の呼び出しではない予約語 */
const NON_CALLABLE_NAMES = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "with",
  "function",
  "return",
  "typeof",
  "void",
  "await",
  "yield",
  "super",
  "import",
  "new",
  "delete",
  "throw",
  "case",
  "in",
  "of",
  "instanceof",
]);

/** 改行の前にあっても、次の行と続く文になる語。これらで始まる行は、前の行の文の続きとして読む */
const CONTINUATION_NAMES = new Set(["in", "instanceof", "of"]);

/** 開き括弧。`${` はテンプレートの中の式の開きである */
const OPENERS = new Set(["(", "[", "{", "${"]);

/** 閉じ括弧 */
const CLOSERS = new Set([")", "]", "}"]);

/** 開き括弧に対応する閉じ括弧 */
const CLOSER_OF: Record<string, string> = { "(": ")", "[": "]", "{": "}", "${": "}" };

/** 識別子の 1 文字目 */
const IDENTIFIER_START = /[\p{ID_Start}$_#]/u;

/** 識別子の 2 文字目以降 */
const IDENTIFIER_PART = /[\p{ID_Continue}$\u200c\u200d]/u;

/** 改行の文字 */
const LINE_BREAK = /[\n\r\u2028\u2029]/u;

/**
 * spec の型を、Node.js の `stripTypeScriptTypes` で空白に置き換える。行と列の位置は変わらない。
 * `stripTypeScriptTypes` が 1 度だけ出す実験的な機能の警告は、lint の出力に混ぜないよう出さない。
 *
 * @param spec - 確認する spec
 */
const stripTypes = (spec: SpecSource): string => {
  const emitWarning = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const message = typeof warning === "string" ? warning : warning.message;
    if (message.includes("stripTypeScriptTypes")) return;
    (emitWarning as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return stripTypeScriptTypes(spec.text, { mode: "strip" });
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    throw new UnreadableSpecError(spec.file, `型を外せない(${reason})`);
  } finally {
    process.emitWarning = emitWarning;
  }
};

/**
 * 直前の字句の後の `/` が、正規表現の始まりかを返す。式を終える字句の後の `/` は割り算である。
 *
 * @param previous - 直前の字句。ファイルの先頭では undefined
 */
const startsRegex = (previous: Token | undefined): boolean => {
  if (!previous) return true;
  if (previous.kind === "literal") return false;
  if (previous.kind === "name") return KEYWORDS_BEFORE_EXPRESSION.has(previous.text);
  if (CLOSERS.has(previous.text)) return previous.regexAfter === true;
  return previous.text !== "++" && previous.text !== "--";
};

/**
 * 型を外した spec を字句に分ける。コメントは捨て、文字列とテンプレートの文字の部分と正規表現は、1 つの `literal` にする。
 * テンプレートの `${ }` の中は、ほかの式と同じく字句に分ける。
 * 括弧の対応が崩れたときと、文字列、テンプレート、正規表現、コメントが閉じないときは、UnreadableSpecError を投げる。
 *
 * @param file - spec のパス。エラーの文に使う
 * @param text - 型を外した spec の中身
 */
const tokenize = (file: string, text: string): Token[] => {
  const tokens: Token[] = [];
  /** 開いている括弧。`regexAfter` は、閉じた後の `/` を正規表現として読むかである */
  const open: { text: string; line: number; regexAfter: boolean }[] = [];
  let index = text.startsWith("#!") ? text.search(LINE_BREAK) : 0;
  if (index < 0) return tokens;
  let lineBreak = false;
  /** index までの行の番号。エラーの文に使う */
  const lineAt = (at: number): number => text.slice(0, at).split(/\r\n|[\n\r\u2028\u2029]/u).length;
  const fail = (reason: string, at: number): never => {
    throw new UnreadableSpecError(file, `${lineAt(at)} 行目の${reason}`);
  };
  /** start から今の位置までを字句にする。テンプレートの文字の部分は、括弧の記号と取り違えないよう、先頭に `` ` `` を付ける */
  const push = (kind: Token["kind"], start: number, prefix = ""): void => {
    tokens.push({ kind, text: prefix + text.slice(start, index), lineBreakBefore: lineBreak });
    lineBreak = false;
  };
  /** テンプレートの文字の部分を、閉じる `` ` `` か、式を開く `${` まで読む */
  const readTemplate = (templateStart: number): void => {
    const start = index;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
      } else if (char === "`") {
        index += 1;
        push("literal", start, "`");
        return;
      } else if (char === "$" && text[index + 1] === "{") {
        push("literal", start, "`");
        open.push({ text: "${", line: index, regexAfter: false });
        const brace = index;
        index += 2;
        push("punct", brace);
        return;
      } else {
        index += 1;
      }
    }
    fail("テンプレートが閉じていない", templateStart);
  };
  while (index < text.length) {
    const char = text[index];
    const start = index;
    if (LINE_BREAK.test(char)) {
      lineBreak = true;
      index += 1;
    } else if (/\s/u.test(char)) {
      index += 1;
    } else if (char === "/" && text[index + 1] === "/") {
      const end = text.slice(index).search(LINE_BREAK);
      index = end < 0 ? text.length : index + end;
    } else if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end < 0) fail("コメントが閉じていない", start);
      index = end + 2;
      if (LINE_BREAK.test(text.slice(start, index))) lineBreak = true;
    } else if (char === "'" || char === '"') {
      index += 1;
      while (text[index] !== char) {
        if (index >= text.length || LINE_BREAK.test(text[index]))
          fail("文字列が閉じていない", start);
        index += text[index] === "\\" ? (text.startsWith("\r\n", index + 1) ? 3 : 2) : 1;
      }
      index += 1;
      push("literal", start);
    } else if (char === "`") {
      index += 1;
      readTemplate(start);
    } else if (char === "}" && open.at(-1)?.text === "${") {
      open.pop();
      index += 1;
      push("punct", start);
      readTemplate(start);
    } else if (IDENTIFIER_START.test(char)) {
      index += 1;
      while (index < text.length && IDENTIFIER_PART.test(text[index])) index += 1;
      push("name", start);
    } else if (/\d/u.test(char) || (char === "." && /\d/u.test(text[index + 1] ?? ""))) {
      index += 1;
      while (
        index < text.length &&
        (/[\w.]/u.test(text[index]) ||
          (/[+-]/u.test(text[index]) &&
            /[eE]/u.test(text[index - 1]) &&
            !/^0[xX]/u.test(text.slice(start, index))))
      )
        index += 1;
      push("literal", start);
    } else if (char === "/" && startsRegex(tokens.at(-1))) {
      index += 1;
      let inClass = false;
      while (inClass || text[index] !== "/") {
        if (index >= text.length || LINE_BREAK.test(text[index]))
          fail("正規表現が閉じていない", start);
        if (text[index] === "\\") index += 1;
        else if (text[index] === "[") inClass = true;
        else if (text[index] === "]") inClass = false;
        index += 1;
      }
      index += 1;
      while (index < text.length && IDENTIFIER_PART.test(text[index])) index += 1;
      push("literal", start);
    } else {
      const punctuator = MULTI_CHAR_PUNCTUATORS.find(
        (candidate) =>
          text.startsWith(candidate, index) &&
          !(candidate === "?." && /\d/u.test(text[index + 2] ?? "")),
      );
      index += punctuator?.length ?? 1;
      const previous = tokens.at(-1);
      push("punct", start);
      const token = tokens[tokens.length - 1];
      if (OPENERS.has(token.text)) {
        const regexAfter =
          token.text === "("
            ? previous?.kind === "name" && KEYWORDS_BEFORE_CONDITION.has(previous.text)
            : token.text === "{" &&
              (!previous ||
                TOKENS_BEFORE_BLOCK.has(previous.text) ||
                (previous.kind === "name" && !KEYWORDS_BEFORE_EXPRESSION.has(previous.text)));
        open.push({ text: token.text, line: start, regexAfter });
      } else if (CLOSERS.has(token.text)) {
        const opener = open.pop();
        if (!opener || CLOSER_OF[opener.text] !== token.text)
          fail(`${token.text} に対応する開き括弧が無い`, start);
        token.regexAfter = opener?.regexAfter;
      }
    }
  }
  const unclosed = open.at(-1);
  if (unclosed) fail(`${unclosed.text} が閉じていない`, unclosed.line);
  return tokens;
};

/**
 * 開き括弧の位置から、対応する閉じ括弧の次の位置を返す。tokenize が対応を確認しているので、閉じ括弧は必ずある。
 *
 * @param tokens - spec の字句
 * @param start - 開き括弧の位置
 */
const skipGroup = (tokens: readonly Token[], start: number): number => {
  let depth = 0;
  for (let index = start; index < tokens.length; index += 1) {
    const { text } = tokens[index];
    if (OPENERS.has(text)) depth += 1;
    else if (CLOSERS.has(text)) depth -= 1;
    if (depth === 0) return index + 1;
  }
  return tokens.length;
};

/**
 * 位置 index の字句の前で、セミコロンを省いた文が終わっているかを返す。
 * 前の字句が式を終える字句で、改行の後に識別子か値で始まるときに、終わっているとする。
 *
 * @param tokens - spec の字句
 * @param index - 調べる字句の位置
 */
const endsStatementBefore = (tokens: readonly Token[], index: number): boolean => {
  const token = tokens[index];
  const previous = tokens[index - 1];
  if (!token?.lineBreakBefore || !previous) return false;
  const previousEnds =
    previous.kind !== "punct" ||
    CLOSERS.has(previous.text) ||
    previous.text === "++" ||
    previous.text === "--";
  const tokenStarts =
    token.kind === "literal" || (token.kind === "name" && !CONTINUATION_NAMES.has(token.text));
  return previousEnds && tokenStarts;
};

/**
 * start から式を読み、式の終わりの位置を返す。終わりは、括弧の外の `;`、`,`(stopAtComma のとき)、閉じ括弧の位置か、
 * セミコロンを省いた文の終わりである。終わりの字句は読まない。
 *
 * @param tokens - spec の字句
 * @param start - 式の始まりの位置
 * @param stopAtComma - `,` で終えるか。変数の宣言を `,` で並べるときに true にする
 */
const expressionEnd = (tokens: readonly Token[], start: number, stopAtComma: boolean): number => {
  for (let index = start; index < tokens.length; ) {
    const { text } = tokens[index];
    if (index > start && endsStatementBefore(tokens, index)) return index;
    if (text === ";" || CLOSERS.has(text) || (stopAtComma && text === ",")) return index;
    index = OPENERS.has(text) ? skipGroup(tokens, index) : index + 1;
  }
  return tokens.length;
};

/**
 * 位置 index で文が終わっているか(字句が無い、`;`、閉じ括弧、セミコロンを省いた文の終わり)を返す。
 *
 * @param tokens - spec の字句
 * @param index - 調べる字句の位置
 * @param stopAtComma - `,` も文の終わりとするか
 */
const endsAt = (tokens: readonly Token[], index: number, stopAtComma: boolean): boolean => {
  const token = tokens[index];
  return (
    !token ||
    token.text === ";" ||
    CLOSERS.has(token.text) ||
    (stopAtComma && token.text === ",") ||
    endsStatementBefore(tokens, index)
  );
};

/** 字句の範囲。`end` は含まない */
type Range = { start: number; end: number };

/**
 * `function` の位置から関数を読み、名前と本体の範囲と、読み終えた位置を返す。本体が無ければ body は undefined である。
 *
 * @param tokens - spec の字句
 * @param start - `function` の位置
 */
const readFunction = (
  tokens: readonly Token[],
  start: number,
): { name?: string | undefined; body?: Range; end: number } => {
  let index = start + 1;
  if (tokens[index]?.text === "*") index += 1;
  const name = tokens[index]?.kind === "name" ? tokens[index].text : undefined;
  if (name) index += 1;
  if (tokens[index]?.text !== "(") return { name, end: index };
  index = skipGroup(tokens, index);
  if (tokens[index]?.text !== "{") return { name, end: index };
  const end = skipGroup(tokens, index);
  return { name, body: { start: index, end }, end };
};

/**
 * 変数の初期値が関数(関数式かアロー関数)なら、本体の範囲を返す。関数でなければ undefined を返す。
 * 関数の後に式が続く(`function () {}.bind(x)` のような)ときは、初期値は関数ではないとする。
 *
 * @param tokens - spec の字句
 * @param start - 初期値の始まりの位置
 */
const functionBodyOf = (tokens: readonly Token[], start: number): Range | undefined => {
  let index = start;
  const afterAsync = tokens[index + 1];
  if (
    tokens[index]?.text === "async" &&
    afterAsync &&
    !afterAsync.lineBreakBefore &&
    afterAsync.text !== "=>"
  )
    index += 1;
  let body: Range | undefined;
  if (tokens[index]?.text === "function") {
    body = readFunction(tokens, index).body;
  } else {
    if (tokens[index]?.kind === "name" && tokens[index + 1]?.text === "=>") {
      index += 1;
    } else {
      if (tokens[index]?.text !== "(") return undefined;
      index = skipGroup(tokens, index);
    }
    if (tokens[index]?.text !== "=>") return undefined;
    index += 1;
    body =
      tokens[index]?.text === "{"
        ? { start: index, end: skipGroup(tokens, index) }
        : { start: index, end: expressionEnd(tokens, index, true) };
  }
  if (!body) return undefined;
  return endsAt(tokens, body.end, true) ? body : undefined;
};

/** spec の最上位に定義した関数の、名前と本体の範囲 */
type TopLevelFunction = { name: string; body: Range };

/**
 * `const`、`let`、`var` の位置から宣言を読み、関数を初期値にした変数を functions に足して、宣言の終わりの位置を返す。
 *
 * @param tokens - spec の字句
 * @param start - `const`、`let`、`var` の次の位置
 * @param functions - 見つけた関数を足す先
 */
const readVariableStatement = (
  tokens: readonly Token[],
  start: number,
  functions: TopLevelFunction[],
): number => {
  let index = start;
  while (index < tokens.length) {
    const nameToken = tokens[index];
    if (nameToken.kind !== "name") return expressionEnd(tokens, index, false);
    index += 1;
    if (tokens[index]?.text === "=") {
      const body = functionBodyOf(tokens, index + 1);
      if (body) functions.push({ name: nameToken.text, body });
      index = expressionEnd(tokens, index + 1, true);
    }
    if (tokens[index]?.text !== ",") return index;
    index += 1;
  }
  return index;
};

/**
 * spec の最上位に定義した関数を返す。`function` の宣言と、関数を初期値にした `const`、`let`、`var` を対象にする。
 *
 * @param tokens - spec の字句
 */
const topLevelFunctions = (tokens: readonly Token[]): TopLevelFunction[] => {
  const functions: TopLevelFunction[] = [];
  let index = 0;
  while (index < tokens.length) {
    const start = index;
    while (["export", "default"].includes(tokens[index]?.text ?? "")) index += 1;
    const head = tokens[index];
    let end: number;
    if (head?.text === "async" && tokens[index + 1]?.text === "function") index += 1;
    if (tokens[index]?.text === "function") {
      const fn = readFunction(tokens, index);
      if (fn.name && fn.body) functions.push({ name: fn.name, body: fn.body });
      end =
        fn.body || endsAt(tokens, fn.end, false) ? fn.end : expressionEnd(tokens, fn.end, false);
    } else if (["const", "let", "var"].includes(head?.text ?? "")) {
      end = readVariableStatement(tokens, index + 1, functions);
    } else {
      end = expressionEnd(tokens, index, false);
    }
    index = Math.max(end, start + 1);
    if (tokens[index]?.text === ";") index += 1;
  }
  return functions;
};

/**
 * 関数の本体を調べ、`route` か `routeFromHAR` を呼ぶかと、名前で呼ぶ関数の一覧を返す。
 * `page.route(...)` のように `.` の後に名前を付けた呼び出しを `route` の呼び出しとし、`stub(...)` のように名前だけの呼び出しを、名前で呼ぶ関数とする。
 *
 * @param tokens - spec の字句
 * @param body - 関数の本体の範囲
 */
const scanCalls = (
  tokens: readonly Token[],
  body: Range,
): { routes: boolean; callees: Set<string> } => {
  let routes = false;
  const callees = new Set<string>();
  for (let index = body.start; index < body.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "name") continue;
    const next = tokens[index + 1]?.text === "?." ? index + 2 : index + 1;
    if (tokens[next]?.text !== "(") continue;
    const previous = tokens[index - 1]?.text;
    if (previous === "." || previous === "?.") {
      if (ROUTE_CALLS.has(token.text)) routes = true;
      continue;
    }
    if (previous === "function" || previous === "new" || NON_CALLABLE_NAMES.has(token.text))
      continue;
    const afterArguments = tokens[skipGroup(tokens, next)]?.text;
    if (afterArguments === "{") continue;
    if (token.text === "async" && afterArguments === "=>") continue;
    callees.add(token.text);
  }
  return { routes, callees };
};

/**
 * 1 本の spec の最上位に定義したモックの関数の名前を返す。
 * 同じ spec のモックの関数を呼ぶ関数は、呼ばれる関数より先に書いてあってもモックの関数とする。
 * 型を外せないときと、括弧の対応が崩れたときは、UnreadableSpecError を投げる。
 *
 * @param spec - 確認する spec
 * @param mockFunctions - プロダクトのモックを張る関数の名前。spec の外から import する関数を想定する
 */
export const mockFunctionsOf = (
  spec: SpecSource,
  mockFunctions: readonly string[] = [],
): Set<string> => {
  const tokens = tokenize(spec.file, stripTypes(spec));
  const scanned = topLevelFunctions(tokens).map((fn) => ({
    name: fn.name,
    ...scanCalls(tokens, fn.body),
  }));
  const mocks = new Set(scanned.filter((fn) => fn.routes).map((fn) => fn.name));
  const known = new Set([...mocks, ...mockFunctions]);
  for (let added = true; added; ) {
    added = false;
    for (const fn of scanned) {
      if (mocks.has(fn.name) || ![...fn.callees].some((callee) => known.has(callee))) continue;
      mocks.add(fn.name);
      known.add(fn.name);
      added = true;
    }
  }
  return mocks;
};

/**
 * 同じ名前のモックの関数が 2 本以上の spec にあるものを、定義した spec の多い順に返す。
 *
 * @param specs - 確認する spec
 * @param mockFunctions - プロダクトのモックを張る関数の名前
 */
export const findDuplicateMocks = (
  specs: readonly SpecSource[],
  mockFunctions: readonly string[] = [],
): DuplicateMock[] => {
  const filesByName = new Map<string, string[]>();
  for (const spec of specs) {
    for (const name of mockFunctionsOf(spec, mockFunctions)) {
      filesByName.set(name, [...(filesByName.get(name) ?? []), spec.file]);
    }
  }
  return [...filesByName]
    .filter(([, files]) => files.length >= 2)
    .map(([name, files]) => ({ name, files: files.toSorted() }))
    .toSorted((a, b) => b.files.length - a.files.length || a.name.localeCompare(b.name));
};

/**
 * dir の下の spec のパスを、並べて返す。
 *
 * @param dir - 探すディレクトリ。テストのルートディレクトリの下の `specs/`
 */
export const listSpecFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(SPEC_SUFFIX))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .toSorted();

/**
 * 重なりを人が読む形にする。
 *
 * @param duplicates - findDuplicateMocks の結果
 */
export const formatDuplicates = (duplicates: readonly DuplicateMock[]): string =>
  [
    `同じ名前のモックの関数が、2 本以上の spec に定義されている(${duplicates.length} 種類)。`,
    "fixtures/mocks/<API のドメイン>.ts に 1 つにまとめ、spec から import する。",
    "モックを張ってから画面を操作する関数は、モックを fixtures/mocks/ に、操作を同じディレクトリなら specs/<dir>/steps.ts に分けてから、モックを 1 つにまとめる。",
    ...duplicates.flatMap(({ name, files }) => [
      `${name}(${files.length} 本)`,
      ...files.map((file) => `  ${file}`),
    ]),
  ].join("\n");

/**
 * コマンドラインから実行したときの入り口。重なりがあれば 1 を、`specs/` が無いときと読めない spec があるときは 2 を返す。
 *
 * @param args - コマンドラインの引数。`--tests-dir` と、繰り返せる `--mock-function` を受ける
 */
export const main = (args: readonly string[]): number => {
  const { values } = parseArgs({
    args: [...args],
    options: {
      "tests-dir": { type: "string", default: "tests" },
      "mock-function": { type: "string", multiple: true, default: [] },
    },
  });
  const specsDir = path.join(values["tests-dir"], "specs");
  let files: string[];
  try {
    files = listSpecFiles(specsDir);
  } catch {
    console.error(`${specsDir} を読めない。--tests-dir にテストのルートディレクトリを渡す`);
    return 2;
  }
  const specs = files.map((file) => ({ file, text: readFileSync(file, "utf8") }));
  let duplicates: DuplicateMock[];
  try {
    duplicates = findDuplicateMocks(specs, values["mock-function"]);
  } catch (error) {
    if (!(error instanceof UnreadableSpecError)) throw error;
    console.error(`spec を読めないので、重なりを確認できない。${error.message}`);
    return 2;
  }
  if (duplicates.length === 0) return 0;
  console.error(formatDuplicates(duplicates));
  return 1;
};

const invoked =
  process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
if (invoked) process.exitCode = main(process.argv.slice(2));
