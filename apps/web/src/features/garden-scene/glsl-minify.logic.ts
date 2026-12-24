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

/**
 * GLSL の文字列から、コメントと余分な空白と改行を除く。
 * `#` で始まる行は、行の中を変えず、前後の改行を残す。
 * @param source GLSL の全体か、つなげて使う一部
 * @returns 意味の変わらない、短い GLSL
 * @example
 * ```ts
 * minifyGlsl("float a = 1.0;\n  float b = a;"); // "float a=1.0;float b=a;"
 * ```
 */
export function minifyGlsl(source: string): string {
  const leading = /^\s*/.exec(source)?.[0] ?? "";
  const trailing = leading === source ? "" : (/\s*$/.exec(source)?.[0] ?? "");
  const lines = source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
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
  if (afterDirective && trailing !== "") body += "\n";
  return `${edge(leading)}${body}${body.endsWith("\n") ? "" : edge(trailing)}`;
}
