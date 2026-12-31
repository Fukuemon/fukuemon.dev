/**
 * コピーレフトの部品のソースの控えを、組ごとの tar にする関数と、配る一覧（unkernel-sources.json）の読み取り。
 *
 * 一覧は、組、版、固定したコミット、入手先の URL、SHA-256、できる tar の大きさと SHA-256 を持つ。
 * tar は、同じ中身から同じバイト列ができる ustar にする。中の圧縮ファイルは圧縮し直さない。
 */

import { readFileSync } from "node:fs";
import { isCopyleft, renderNotice, sha256Hex, sortComponents } from "./unkernel-images.mts";
import type { Component, NoticeSubject, Result } from "./unkernel-images.mts";
import { renderLicenseSections } from "./unkernel-licenses.mts";
import type { ComponentEvidence } from "./unkernel-licenses.mts";

/** 組の中の 1 ファイル。`url` が無いファイルは、固定したコミットの aports から取る。 */
type SourceFile = Readonly<{ path: string; url?: string; sha256: string }>;

/** 控えの 1 組。 */
export type SourceGroup = Readonly<{
  name: string;
  version: string;
  commit: string;
  /** NOTICE.md に書く、控えに含むもの。 */
  contents: string;
  /** この組を控えにする部品の purl。 */
  purls: readonly string[];
  /** カーネルの部品の組だけが持つ。ほかの unkernel には当てない。 */
  unkernelVersion?: string;
  /** aports のパッケージのディレクトリ名。 */
  aportsPackage?: string;
  files: readonly SourceFile[];
  tar: Readonly<{ size: number; sha256: string }>;
}>;

const APORTS_RAW = "https://raw.githubusercontent.com/alpinelinux/aports";
const BLOCK = 512;
const END_BLOCKS = 2;
const HASH_PREFIX_LENGTH = 8;
const FILE_MODE = 0o644;
const CHECKSUM_DIGITS = 6;
const OCTAL = 8;

/** ustar のヘッダの欄の長さ。 */
const NAME_FIELD = 100;
const NUMBER_FIELD = 8;
const LONG_NUMBER_FIELD = 12;
const TYPE_FIELD = 1;
const OWNER_NAME_FIELD = 32;
const PREFIX_FIELD = 155;

/** 一覧の外側の形を確かめる。1 件ずつの中身は、テストが実物を読んで確かめる。 */
function isSourceList(data: unknown): data is Readonly<{ groups: readonly SourceGroup[] }> {
  return (
    typeof data === "object" && data !== null && "groups" in data && Array.isArray(data.groups)
  );
}

/** 配る控えの一覧を読む。 */
export function readSources(file: string): readonly SourceGroup[] {
  const data: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isSourceList(data)) throw new Error("unkernel-sources.json に groups の配列がない");
  return data.groups;
}

/** 組の 1 ファイルを取得する URL。 */
export function sourceUrl(group: SourceGroup, file: SourceFile): string {
  if (file.url !== undefined) return file.url;
  if (group.aportsPackage === undefined)
    throw new Error(`入手先の URL がない: ${group.name}/${file.path}`);
  const name = file.path.replace(/^aports\//, "");
  return `${APORTS_RAW}/${group.commit}/main/${group.aportsPackage}/${name}`;
}

/** 控えの `/images/` からの相対パス。中身が変われば名前が変わるように、tar の SHA-256 の先頭を含める。 */
export function sourcePath(group: SourceGroup): string {
  return `sources/${group.name}/${group.version}-${group.tar.sha256.slice(0, HASH_PREFIX_LENGTH)}.tar`;
}

/** 数値の欄は、末尾を NUL にした 0 詰めの 8 進数にする。 */
const octal = (value: number, length: number): string =>
  `${value.toString(OCTAL).padStart(length - 1, "0")}\0`;

/** 名前の欄に入らないパスは、`/` の位置で prefix の欄と分ける。 */
function splitName(path: string): Readonly<{ prefix: string; name: string }> {
  if (Buffer.byteLength(path) <= NAME_FIELD) return { prefix: "", name: path };
  for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1)) {
    const prefix = path.slice(0, at);
    const name = path.slice(at + 1);
    if (Buffer.byteLength(name) <= NAME_FIELD && Buffer.byteLength(prefix) <= PREFIX_FIELD)
      return { prefix, name };
  }
  throw new Error(`tar に入れる名前が長い: ${path}`);
}

/** 文字列を、長さが決まった欄にする。 */
function field(value: string, length: number): Buffer {
  const bytes = Buffer.alloc(length);
  bytes.write(value, "utf8");
  return bytes;
}

/** 1 ファイルの ustar のヘッダ。時刻、所有者、権限は固定する。 */
function tarHeader(path: string, size: number): Buffer {
  const { prefix, name } = splitName(path);
  const header = (checksum: string): Buffer => {
    const fields = Buffer.concat([
      field(name, NAME_FIELD),
      field(octal(FILE_MODE, NUMBER_FIELD), NUMBER_FIELD),
      field(octal(0, NUMBER_FIELD), NUMBER_FIELD),
      field(octal(0, NUMBER_FIELD), NUMBER_FIELD),
      field(octal(size, LONG_NUMBER_FIELD), LONG_NUMBER_FIELD),
      field(octal(0, LONG_NUMBER_FIELD), LONG_NUMBER_FIELD),
      field(checksum, NUMBER_FIELD),
      field("0", TYPE_FIELD),
      field("", NAME_FIELD),
      field("ustar\u000000", NUMBER_FIELD),
      field("", OWNER_NAME_FIELD),
      field("", OWNER_NAME_FIELD),
      field("", NUMBER_FIELD),
      field("", NUMBER_FIELD),
      field(prefix, PREFIX_FIELD),
    ]);
    return Buffer.concat([fields], BLOCK);
  };
  // constraint: ustar の checksum は、checksum の欄を空白にしたヘッダのバイトの合計である
  const sum = header(" ".repeat(NUMBER_FIELD)).reduce((total, byte) => total + byte, 0);
  return header(`${sum.toString(OCTAL).padStart(CHECKSUM_DIGITS, "0")}\0 `);
}

/** ファイルを名前のコードポイントの順に並べた tar を作る。 */
export function buildTar(
  entries: readonly Readonly<{ name: string; bytes: Uint8Array }>[],
): Buffer {
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const parts: Uint8Array[] = [];
  for (const { name, bytes } of sorted) {
    const padding = (BLOCK - (bytes.byteLength % BLOCK)) % BLOCK;
    parts.push(tarHeader(name, bytes.byteLength), bytes, Buffer.alloc(padding));
  }
  parts.push(Buffer.alloc(BLOCK * END_BLOCKS));
  return Buffer.concat(parts);
}

/** 組の tar を作る。SHA-256 が一覧と合わないファイルがあれば失敗にする。 */
export function buildSourceTar(group: SourceGroup, read: (file: SourceFile) => Uint8Array): Buffer {
  return buildTar(
    group.files.map((file) => {
      const bytes = read(file);
      const actual = sha256Hex(bytes);
      if (actual !== file.sha256)
        throw new Error(`SHA-256 が合わない: ${group.name}/${file.path}（${actual}）`);
      return { name: `${group.name}-${group.version}/${file.path}`, bytes };
    }),
  );
}

/** 部品の控えの組。カーネルの組は、指定の unkernel の版のときだけ返す。 */
function groupsFor(
  groups: readonly SourceGroup[],
  component: Component,
  unkernelVersion: string,
): readonly SourceGroup[] {
  return groups.filter(
    (group) =>
      group.purls.includes(component.purl) &&
      (group.unkernelVersion === undefined || group.unkernelVersion === unkernelVersion),
  );
}

/** purl ごとの、控えへの Markdown のリンク。NOTICE.md と同じ配信元なので、パスだけにする。 */
function sourceLinks(
  groups: readonly SourceGroup[],
  components: readonly Component[],
  unkernelVersion: string,
): ReadonlyMap<string, readonly string[]> {
  return new Map(
    components.flatMap((component) => {
      const links = groupsFor(groups, component, unkernelVersion).map((group) => {
        const path = `/images/${sourcePath(group)}`;
        return `[${path}](${path})`;
      });
      return links.length === 0 ? [] : [[component.purl, links] as const];
    }),
  );
}

/** NOTICE.md の控えの節。控えのある部品が無いときは空文字になる。 */
function renderSourceSection(
  groups: readonly SourceGroup[],
  components: readonly Component[],
  unkernelVersion: string,
): string {
  const rows = components.flatMap((component) =>
    groupsFor(groups, component, unkernelVersion).map((group) => {
      const path = `/images/${sourcePath(group)}`;
      return `| ${component.name} ${component.version} | [${path}](${path}) | ${group.contents} |`;
    }),
  );
  if (rows.length === 0) return "";
  return [
    "",
    "## ソースの控え",
    "",
    "次の部品のソースの控えは、このファイルと同じ配信元から取得できる。",
    "",
    "| 部品 | 控え | 含むもの |",
    "| --- | --- | --- |",
    ...[...rows].sort(),
    "",
  ].join("\n");
}

/** tarball にソースが無い部品の案内。同じ入手先の部品は 1 行にまとめる。 */
function upstreamNotes(
  components: readonly Component[],
  evidence: ReadonlyMap<string, ComponentEvidence>,
): readonly string[] {
  const namesByPlace = new Map<string, string[]>();
  for (const c of sortComponents(components)) {
    const source = evidence.get(c.purl)?.upstreamSource;
    if (source === undefined) continue;
    const { repository, tag, commit } = source;
    const place = `上流のリポジトリ <${repository}> のタグ [${tag}](${repository}/tree/${tag})（コミット \`${commit}\`）`;
    namesByPlace.set(place, [...(namesByPlace.get(place) ?? []), `${c.name} ${c.version}`]);
  }
  return [...namesByPlace].map(
    ([place, names]) =>
      `${names.join("、")} の npm の tarball には、コンパイル前のソースが無い。ソースは${place}にある。`,
  );
}

/**
 * NOTICE.md の全体を、部品の表、控えの節、部品ごとの節の順で作る。
 * GPL か LGPL（AGPL を含む）の部品に控えの組が無いと失敗にする。
 */
export function renderNoticeFile(
  subject: NoticeSubject,
  components: readonly Component[],
  evidence: ReadonlyMap<string, ComponentEvidence>,
  standardTexts: ReadonlyMap<string, string>,
  sources: Readonly<{ groups: readonly SourceGroup[]; unkernelVersion: string }>,
): Result<string> {
  const { groups, unkernelVersion } = sources;
  const uncovered = components.filter(
    (c) => isCopyleft(c.license) && groupsFor(groups, c, unkernelVersion).length === 0,
  );
  if (uncovered.length > 0) {
    const error = uncovered.map((c) => `${c.name} ${c.version}: ソースの控えがない`).join("\n");
    return { ok: false, error };
  }
  const sections = renderLicenseSections(
    components,
    evidence,
    standardTexts,
    sourceLinks(groups, components, unkernelVersion),
  );
  if (!sections.ok) return sections;
  const [first, ...rest] = subject.sourceNotes;
  const sourceNotes = [
    ...(first === undefined ? [] : [first]),
    ...upstreamNotes(components, evidence),
    ...rest,
  ];
  const value =
    renderNotice({ ...subject, sourceNotes }, components) +
    renderSourceSection(groups, components, unkernelVersion) +
    sections.value;
  return { ok: true, value };
}
