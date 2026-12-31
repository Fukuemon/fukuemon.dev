/**
 * NOTICE.md に足す、部品ごとの著作権表示とライセンス全文を、入力から決定的に作る関数の集まり。
 *
 * 入出力はこのファイルに持たない。ファイルの読み込みは build-unkernel-images.mts が担う。
 */

import { sortComponents } from "./unkernel-images.mts";
import type { Component, Result } from "./unkernel-images.mts";

/** 部品の配布ファイルにある、ライセンスの文書 1 つ。 */
export type LicenseFile = Readonly<{
  name: string;
  text: string;
  /** 全文か。全文でない知らせ（移転先を案内する HTML など）は、共通の全文も併せて載せる。 */
  complete: boolean;
}>;

/** 部品の配布ファイルから取れたもの。 */
export type ComponentEvidence = Readonly<{
  copyrights: readonly string[];
  files: readonly LicenseFile[];
  /** 部品に同梱された第三者の表示の文書。部品自身の著作権表示とライセンス全文には数えない。 */
  thirdParty?: readonly LicenseFile[];
  /** 文書を上流から補ったときの、取得元。 */
  origins?: readonly string[];
  /** 表示が一部のファイルのものであるときの、そのファイル名と版。 */
  representative?: Readonly<{ file: string; ref: string }>;
  /** 全部の表示を、同梱しないファイルから補ったときの、そのファイル名と版。 */
  copyrightSource?: Readonly<{ file: string; ref: string }>;
  /** 配布の tarball にコンパイル前のソースが無い部品の、上流の入手先。 */
  upstreamSource?: UpstreamSource;
}>;

/** 上流のリポジトリの、版に対応するタグとコミット。 */
export type UpstreamSource = Readonly<{ repository: string; tag: string; commit: string }>;

/** 共通の全文のうち、別の識別子の本文を使うもの。 */
const TEXT_ALIASES: ReadonlyMap<string, string> = new Map([["GPL-2.0-or-later", "GPL-2.0-only"]]);

const NO_COPYRIGHT = "配布ファイルに著作権の表示なし";
const PUBLIC_DOMAIN_LICENSE = "blessing";
const MIN_FENCE = 3;
const HEXADECIMAL = 16;
const DECIMAL = 10;
/** 数値の文字参照の `#x` の長さ */
const HEX_MARK_LENGTH = 2;

const LINE_PREFIX = /^[\s>*#/_-]*(?:<!--\s*)?/;
const LINE_SUFFIX = /\s*(?:-->|\*\/|\*\*|__)\s*$/;
const COPYRIGHT_WITH_MARK =
  /^(?:(?:portions\s+)?copyright(?:\*\*|__)?\s*:?\s*(?:\(c\)|©|(?:19|20)\d\d)|©|\(c\)\s*(?:19|20)\d\d)/i;
/** 年も記号もない `Copyright Joyent, Inc.` の形。条文の語が続くものは除く。 */
const COPYRIGHT_WITH_NAME =
  /^Copyright\s+(?!(?:Act|Holder|Law|License|Notice|Office|Owner|Protection)s?\b)[A-Z]/;
/** ライセンス本文に含まれる、記入例と本文そのものの著作権表示。 */
const TEMPLATE_LINES: readonly RegExp[] = [
  /free software foundation/i,
  /perl foundation/i,
  /respective copyright owners/i,
  /\[(?:yyyy|year|fullname|name[^\]]*|copyright[^\]]*)\]/i,
  /\{(?:yyyy|year|fullname|name[^}]*|owner[^}]*)\}/i,
  /<(?:year|yyyy|name of author|owner|copyright holders?|holders?|author)>/i,
  /\b(?:19xx|20xx|yyyy)\b/i,
];

/** 本文から著作権の表示の行を取り出す。出た順を保ち、重複と記入例を除く。 */
export function extractCopyrights(texts: readonly string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const raw of text.split("\n")) {
      const line = raw.replace(LINE_PREFIX, "").replace(LINE_SUFFIX, "").trim();
      if (!COPYRIGHT_WITH_MARK.test(line) && !COPYRIGHT_WITH_NAME.test(line)) continue;
      if (TEMPLATE_LINES.some((pattern) => pattern.test(line))) continue;
      found.add(line);
    }
  }
  return [...found];
}

/** Markdown の最初の見出しより前の部分を返す。 */
export function markdownPreamble(text: string): string {
  const at = text.search(/^#{1,6}\s/m);
  return at < 0 ? text : text.slice(0, at);
}

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
  ["copy", "©"],
]);

/** 文字参照を 1 回だけ復号する。知らない名前は、そのまま残す。 */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (!body.startsWith("#")) return NAMED_ENTITIES.get(body.toLowerCase()) ?? whole;
    const hex = body[1]?.toLowerCase() === "x";
    return String.fromCodePoint(
      Number.parseInt(body.slice(hex ? HEX_MARK_LENGTH : 1), hex ? HEXADECIMAL : DECIMAL),
    );
  });
}

/** HTML を、タグのない読める文章にする。 */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<(?:br|\/(?:p|div|i|li|title|h[1-6]|tr))\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return `${decodeEntities(stripped)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n\n")}\n`;
}

/** ライセンスの式を、識別子と例外の一覧に分ける。 */
function licenseIdentifiers(license: string): string[] {
  return license.split(/[\s()]+/).filter((token) => !["", "AND", "OR", "WITH"].includes(token));
}

/** 本文中のバッククォートの連続より長いフェンスで、本文を囲む。 */
function fenced(text: string): string[] {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(MIN_FENCE, longest + 1));
  return [`${fence}text`, text.replace(/\n+$/, ""), fence];
}

/**
 * NOTICE.md の末尾に足す、部品ごとの節と共通ライセンス全文の節を作る。部品が 0 件のときは空文字になる。
 *
 * @param components NOTICE.md に載せる部品
 * @param evidence purl ごとの、配布ファイルから取れたもの
 * @param standardTexts SPDX の識別子ごとの標準の全文
 * @param sourceLinks purl ごとの、ソースの控えへのリンク。一部のファイルの表示を載せる部品に無いと失敗にする
 */
export function renderLicenseSections(
  components: readonly Component[],
  evidence: ReadonlyMap<string, ComponentEvidence>,
  standardTexts: ReadonlyMap<string, string>,
  sourceLinks: ReadonlyMap<string, readonly string[]> = new Map(),
): Result<string> {
  if (components.length === 0) return { ok: true, value: "" };
  const lines = ["", "## 部品ごとの著作権表示とライセンス", ""];
  const referenced = new Set<string>();
  const problems: string[] = [];
  for (const c of sortComponents(components)) {
    const {
      copyrights,
      files,
      thirdParty = [],
      origins = [],
      representative,
      copyrightSource,
    } = evidence.get(c.purl) ?? { copyrights: [], files: [] };
    lines.push(`### ${c.name} ${c.version}`, "", `- ライセンス: ${c.license}`);
    if (representative !== undefined) {
      const links = sourceLinks.get(c.purl);
      if (links === undefined) problems.push(`${c.name} ${c.version}: ソースの控えがない`);
      else
        lines.push(
          `- 著作権表示（一部のファイルの表示。取得元: ${representative.ref} の \`${representative.file}\`）:`,
          ...copyrights.map((line) => `  - ${line}`),
          `- 全ての著作権表示は、ソースの控えにある: ${links.join("、")}`,
        );
    } else if (copyrights.length > 0) {
      lines.push("- 著作権表示:", ...copyrights.map((line) => `  - ${line}`));
      if (copyrightSource !== undefined)
        lines.push(`- 著作権表示の取得元: ${copyrightSource.ref} の \`${copyrightSource.file}\``);
    } else {
      const note = c.license === PUBLIC_DOMAIN_LICENSE ? "（パブリックドメイン宣言）" : "";
      lines.push(`- 著作権表示: ${NO_COPYRIGHT}${note}`);
    }
    if (files.length > 0)
      lines.push(`- 同梱のファイル: ${files.map((file) => `\`${file.name}\``).join("、")}`);
    if (origins.length > 0)
      lines.push("- 同梱のファイルの取得元:", ...origins.map((line) => `  - ${line}`));
    if (thirdParty.length > 0) {
      const names = thirdParty.map((file) => `\`${file.name}\``).join("、");
      lines.push(`- 同梱の第三者ライセンス文書: ${names}`);
    }
    if (!files.some((file) => file.complete)) {
      const ids = licenseIdentifiers(c.license);
      for (const id of ids) {
        const textId = TEXT_ALIASES.get(id) ?? id;
        if (standardTexts.has(textId)) referenced.add(textId);
        else problems.push(`${c.name} ${c.version}: 標準の全文がない: ${id}`);
      }
      const labels = ids.map((id) => {
        const textId = TEXT_ALIASES.get(id);
        return textId === undefined ? id : `${id}（本文は ${textId}）`;
      });
      lines.push(`- ライセンス全文: 「共通ライセンス全文」の ${labels.join("、")}`);
    } else lines.push("- ライセンス全文: 次の同梱のファイル");
    lines.push("");
    for (const file of [...files, ...thirdParty])
      lines.push(`#### ${file.name}`, "", ...fenced(file.text), "");
  }
  if (problems.length > 0) return { ok: false, error: problems.join("\n") };
  if (referenced.size > 0) {
    lines.push("## 共通ライセンス全文", "");
    for (const id of [...referenced].sort())
      lines.push(`### ${id}`, "", ...fenced(standardTexts.get(id) ?? ""), "");
  }
  return { ok: true, value: lines.join("\n") };
}
