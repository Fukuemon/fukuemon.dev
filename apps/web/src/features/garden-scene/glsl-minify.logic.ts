const PUNCTUATION = /[=+\-*/,(){}[\]<>;?:&|!]/;

/** 詰めると別の字句になる組。`+ +`、`- -` と、コメントの始まりになる `/ /`、`/ *` */
const mustKeepSpace = (before: string, after: string): boolean =>
  (before === "+" && after === "+") ||
  (before === "-" && after === "-") ||
  (before === "/" && (after === "/" || after === "*"));

/** 空白 1 文字の置き換え先。前後のどちらかが記号で、つなげても別の字句にならないときは除く */
function squeezeSpace(space: string, at: number, line: string): string {
  const before = line.charAt(at - 1);
  const after = line.charAt(at + 1);
  if (mustKeepSpace(before, after)) return space;
  return PUNCTUATION.test(before) || PUNCTUATION.test(after) ? "" : space;
}

const squeezeLine = (line: string): string => line.replace(/\s+/g, " ").replace(/ /g, squeezeSpace);

/** 前後につなぐ文字列と字句がくっつかないように、端の空白は 1 文字残す */
const edge = (whitespace: string): string => {
  if (whitespace === "") return "";
  return whitespace.includes("\n") ? "\n" : " ";
};

const leadingSpace = (text: string): string => /^\s*/.exec(text)?.[0] ?? "";
const trailingSpace = (text: string): string => /\s*$/.exec(text)?.[0] ?? "";

// constraint: 行とブロックのコメントは、1 つの正規表現で先に現れたほうから除く。順に分けて除くと、行のコメントの中の `/*` が後ろのコードを消す
const COMMENT = /\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

// constraint: `\` の行の継続と CR は、庭と three のシェーダーに無い。行の区切りを読み違えないように、詰めない
const UNSUPPORTED = /[\\\r]/;

/** 断片の端の `/` と `*` は、隣の断片とつながってコメントの区切りになりうる */
const JOINS_COMMENT = /^\s*[/*]|[/*]\s*$/;

/** コメントを除く。`endsInLineComment` は、行のコメントが閉じないまま文字列が終わること */
function stripComments(source: string): Readonly<{ code: string; endsInLineComment: boolean }> {
  let endsInLineComment = false;
  const code = source.replace(COMMENT, (comment: string, at: number) => {
    if (comment.startsWith("/*")) return " ";
    endsInLineComment = at + comment.length === source.length;
    return "";
  });
  return { code, endsInLineComment };
}

/**
 * GLSL の文字列から、コメントと余分な空白と改行を除く。
 * `#` で始まる行は、行の中を変えず、前後の改行を残す。
 * 閉じないブロックのコメント、`\`、CR があるときは、元のまま返す。
 * @param source GLSL の全体か、つなげて使う一部
 * @returns 意味の変わらない、短い GLSL
 * @example
 * ```ts
 * minifyGlsl("float a = 1.0;\n  float b = a;"); // "float a=1.0;float b=a;"
 * ```
 */
export function minifyGlsl(source: string): string {
  const { code } = stripComments(source);
  if (UNSUPPORTED.test(source) || code.includes("/*")) return source;
  const lines = code
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const leading = leadingSpace(source);
  const trailing = leading === source ? "" : trailingSpace(source);
  let body = "";
  let afterDirective = false;
  for (const line of lines) {
    const directive = line.startsWith("#");
    const text = directive ? line : squeezeLine(line);
    if (body !== "") {
      if (directive || afterDirective) body += "\n";
      else if (!PUNCTUATION.test(body.slice(-1)) && !PUNCTUATION.test(text.charAt(0))) body += " ";
      else if (mustKeepSpace(body.slice(-1), text.charAt(0))) body += " ";
    }
    body += text;
    afterDirective = directive;
  }
  // constraint: `#` の行の後の改行は、コメントの後ろにあるときも残す
  const endsDirective = afterDirective && trailingSpace(code).includes("\n");
  return `${edge(leading)}${body}${endsDirective ? "\n" : edge(trailing)}`;
}

/** コメントか `#` の行が、文字列の終わりで閉じていないか */
function runsPastEnd(source: string): boolean {
  const { code, endsInLineComment } = stripComments(source);
  const lastLine = code.slice(code.lastIndexOf("\n") + 1);
  return endsInLineComment || code.includes("/*") || lastLine.trimStart().startsWith("#");
}

/**
 * 埋め込みを挟んでつながる GLSL の断片を、まとめて詰める。
 * 次のどれかに当たるときは、どれも詰めない。
 * - `\` か CR を含む断片がある。
 * - 端が `/` か `*` の断片がある。
 * - 最後の要素を除く断片の終わりを、コメントか `#` の行がまたぐ。
 * @param pieces 差し込まれる順を問わない断片。テンプレートの終わりの文字の部分は最後に置く
 * @returns 断片ごとの詰めた結果。詰められないときは null
 * @example
 * ```ts
 * minifyGlslPieces(["#define N ", ";"]); // null
 * ```
 */
export function minifyGlslPieces(pieces: readonly string[]): string[] | null {
  if (pieces.some((piece) => UNSUPPORTED.test(piece) || JOINS_COMMENT.test(piece))) return null;
  if (pieces.slice(0, -1).some(runsPastEnd)) return null;
  return pieces.map(minifyGlsl);
}
