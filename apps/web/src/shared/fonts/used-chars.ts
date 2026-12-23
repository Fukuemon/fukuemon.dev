import { readFile } from "node:fs/promises";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { FontRules } from "./font-rules";

const FIRST_NON_LATIN_CODE_POINT = 0x2000;

type HtmlNode = DefaultTreeAdapterMap["node"];

/** 子の要素と、template の中身を返す */
const childrenOf = (node: HtmlNode): HtmlNode[] => [
  ...("childNodes" in node ? node.childNodes : []),
  ...("content" in node ? node.content.childNodes : []),
];

/** HTML の style 要素の中身を返す */
export function styleTexts(html: string): string[] {
  const out: string[] = [];
  const walk = (node: HtmlNode): void => {
    if ("tagName" in node && node.tagName === "style") {
      for (const child of node.childNodes) if ("value" in child) out.push(child.value);
    }
    for (const child of childrenOf(node)) walk(child);
  };
  walk(parse(html));
  return out;
}

/**
 * HTML の字を集める。クラスを持つ要素の子孫は font-family を継ぐので、子孫の字も集める。
 * every が true のときは、全ての要素の字を集める。
 * script の字は、JS と同じく U+2000 から上だけを集める。
 * 描く文言を持つ island の script は、見出しの字を描くことがある
 */
export function htmlChars(
  html: string,
  { classes, family, every = false }: { classes: Set<string>; family: string; every?: boolean },
): Set<string> {
  const out = new Set<string>();
  const add = (text: string | undefined, min = 0) => {
    for (const c of text ?? "") if ((c.codePointAt(0) ?? 0) >= min) out.add(c);
  };
  const walk = (node: HtmlNode, applied: boolean): void => {
    if ("tagName" in node) {
      const attr = (name: string) => node.attrs.find((a) => a.name === name)?.value;
      if (node.tagName === "script") {
        for (const child of node.childNodes)
          if ("value" in child) add(child.value, FIRST_NON_LATIN_CODE_POINT);
        return;
      }
      if (node.tagName === "style") return;
      const here =
        applied ||
        attr("style")?.includes(family) === true ||
        (attr("class")
          ?.split(/\s+/)
          .some((c) => classes.has(c)) ??
          false);
      if (here) for (const name of ["placeholder", "value", "alt"]) add(attr(name));
      for (const child of childrenOf(node)) walk(child, here);
    } else if ("value" in node) {
      if (applied) add(node.value);
    } else {
      for (const child of childrenOf(node)) walk(child, applied);
    }
  };
  walk(parse(html), every);
  return out;
}

/** CSS の content に書いた文字列の字を集める。擬似要素が描く字は、書体を当てる要素のものと区別できない */
const cssContentChars = (css: string): string =>
  [...css.matchAll(/content:\s*"([^"]*)"/g)].map((m) => m[1]).join("");

/**
 * 字を集める。HTML は、書体を当てる要素の字だけを集める。
 * 要素を特定できないセレクタがあるときは、全ての要素の字を集める。
 * JS の字は U+2000 から上だけを集める。
 * JS は island が描く文言を持つが、ライブラリの欧文の表まで拾うと Latin の分割が減らない
 */
export async function usedChars(
  files: string[],
  css: string[],
  rules: FontRules,
  family: string,
): Promise<Set<string>> {
  const used = new Set<string>();
  const every = rules.unresolved.length > 0;
  for (const f of css) for (const c of cssContentChars(await readFile(f, "utf8"))) used.add(c);
  for (const f of files) {
    if (f.endsWith(".html")) {
      const html = await readFile(f, "utf8");
      for (const c of htmlChars(html, { classes: rules.classes, family, every })) used.add(c);
      for (const style of styleTexts(html)) for (const c of cssContentChars(style)) used.add(c);
    } else if (f.endsWith(".js")) {
      for (const c of await readFile(f, "utf8"))
        if ((c.codePointAt(0) ?? 0) >= FIRST_NON_LATIN_CODE_POINT) used.add(c);
    }
  }
  return used;
}
