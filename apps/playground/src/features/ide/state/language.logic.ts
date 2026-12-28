import { nameOf } from "./tree.logic";

const LANGUAGE_NAMES: ReadonlyMap<string, string> = new Map(
  Object.entries({
    js: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    jsx: "JavaScript React",
    ts: "TypeScript",
    mts: "TypeScript",
    cts: "TypeScript",
    tsx: "TypeScript React",
    json: "JSON",
    go: "Go",
    css: "CSS",
    html: "HTML",
    md: "Markdown",
    sql: "SQL",
  }),
);

/** ステータスバーに出す言語の名前。エディタで色を付けない言語も名前は出し、表に無い拡張子は「プレーンテキスト」にする。 */
export function languageNameOf(path: string): string {
  return LANGUAGE_NAMES.get(extensionOf(path)) ?? "プレーンテキスト";
}

/** ファイルの名前の最後の「.」の後を、小文字で返す。拡張子の無い名前と、「.」で始まる名前は空の文字にする。 */
function extensionOf(path: string): string {
  const name = nameOf(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** エディタで色を付ける言語。JavaScript の系統は、JSX と TypeScript の有無を持つ。 */
export type Language = { kind: "javascript"; jsx: boolean; typescript: boolean } | { kind: "json" };

/** ファイルの拡張子から、エディタで色を付ける言語を決める。決まらないときは undefined で、色を付けない。 */
export function languageOf(path: string): Language | undefined {
  switch (extensionOf(path)) {
    case "js":
    case "mjs":
    case "cjs":
      return { kind: "javascript", jsx: false, typescript: false };
    case "jsx":
      return { kind: "javascript", jsx: true, typescript: false };
    case "ts":
    case "mts":
    case "cts":
      return { kind: "javascript", jsx: false, typescript: true };
    case "tsx":
      return { kind: "javascript", jsx: true, typescript: true };
    case "json":
      return { kind: "json" };
    default:
      return undefined;
  }
}
