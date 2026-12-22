/** url() の中身。引用符で囲んでも囲まなくてもよい */
export const FONT_URL = /url\(["']?([^)"']+)["']?\)/g;

/** @font-face の本文の src から、woff2 の URL を返す。無ければ `undefined` を返す */
export const woff2Of = (body: string): string | undefined =>
  [...body.matchAll(FONT_URL)].map(([, url = ""]) => url).find((u) => u.endsWith(".woff2"));

/** 書体の分割の 1 つ。woff2 の URL と、字の範囲 */
export interface Face {
  url: string;
  ranges: [number, number][];
}

/** 文字列を、正規表現の中でその文字列だけに一致する形にする */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** CSS の @font-face から、指定の書体の woff2 と unicode-range を取り出す */
export function parseFaces(css: string, family: string): Face[] {
  const out: Face[] = [];
  const named = new RegExp(`font-family:\\s*["']?${escapeRegExp(family)}["']?\\s*;`, "i");
  for (const [, body = ""] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    if (!named.test(body)) continue;
    const url = woff2Of(body);
    const range = /unicode-range:([^;}]*)/.exec(body)?.[1];
    if (url === undefined || range === undefined) continue;
    out.push({ url, ranges: parseRanges(range) });
  }
  return out;
}

/** unicode-range を、字の範囲に直す。`U+1F??` のワイルドカードは、`?` を下端で 0、上端で F にして読む */
export function parseRanges(range: string): [number, number][] {
  return range.split(",").map((r) => {
    const [lo = "", hi] = r.trim().replace(/^U\+/i, "").split("-");
    const parsed: [number, number] = [
      parseInt(lo.replaceAll("?", "0"), 16),
      parseInt(hi ?? lo.replaceAll("?", "F"), 16),
    ];
    if (parsed.some(Number.isNaN)) throw new Error(`unicode-range を読めない: ${r.trim()}`);
    return parsed;
  });
}

/** 字の符号位置が、範囲のどれかに入るかを返す */
export const inRange = (cp: number, ranges: [number, number][]): boolean =>
  ranges.some(([lo, hi]) => cp >= lo && cp <= hi);

/** 書体を当てる規則のセレクタ */
export interface FontRules {
  /** 書体を当てるクラスの名前 */
  classes: Set<string>;
  /** クラス 1 つでは表せず、要素を特定できないセレクタ */
  unresolved: string[];
}

/**
 * CSS の規則から、書体を持つ規則のセレクタを集める。
 * font-family の先頭に書体を書いたクラスのセレクタだけを、クラスとして読む。
 * 変数やショートハンドで書体を参照する規則は、要素を特定できないものとして返す
 */
export function parseFontRules(css: string, family: string): FontRules {
  const classes = new Set<string>();
  const unresolved: string[] = [];
  const props = new Set<string>();
  const mentions = new RegExp(escapeRegExp(family), "i");
  const direct = new RegExp(`font-family:\\s*["']?${escapeRegExp(family)}`, "i");
  for (const [, head = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = head.slice(head.lastIndexOf(";") + 1).trim();
    if (selectors.startsWith("@") || !mentions.test(body)) continue;
    for (const [, prop = "", value = ""] of body.matchAll(/(--[\w-]+)\s*:([^;]*)/g))
      if (mentions.test(value)) props.add(prop);
    if (!direct.test(body) && !mentions.test(body.replace(/--[\w-]+\s*:[^;]*;?/g, ""))) continue;
    for (const selector of selectors.split(",").map((s) => s.trim())) {
      const name = direct.test(body)
        ? /^\.((?:\\.|[\w-])+)(?:::?[\w-]+)?$/.exec(selector)?.[1]
        : undefined;
      if (name === undefined) unresolved.push(selector);
      else classes.add(name.replace(/\\(.)/g, "$1"));
    }
  }
  for (const prop of props) if (css.includes(`var(${prop}`)) unresolved.push(`var(${prop})`);
  return { classes, unresolved };
}
