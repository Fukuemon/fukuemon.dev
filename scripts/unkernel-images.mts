/**
 * unkernel のイメージの ID、配信パス、起点 JSON、NOTICE.md、sbom.json を、入力から決定的に作る関数の集まり。
 *
 * 入出力はこのファイルに持たない。ファイルの読み書きは build-unkernel-images.mts が担う。
 * 設計は packages/node-runtime/DesignDoc.md の「イメージの配信」に従う。
 */

import { createHash } from "node:crypto";

/** 成功の値か、失敗の理由のどちらかを持つ戻り値。 */
export type Result<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; error: string }>;

/** 成功を作る。 */
const ok = <T,>(value: T): Result<T> => ({ ok: true, value });

/** 失敗を作る。 */
const fail = <T,>(error: string): Result<T> => ({ ok: false, error });

/** 配る部品の出どころ。 */
type ComponentOrigin = "kernel" | "alpine" | "npm";

/** NOTICE.md と sbom.json に載せる 1 つの部品。 */
export type Component = Readonly<{
  origin: ComponentOrigin;
  name: string;
  version: string;
  /** SPDX の識別子か式。 */
  license: string;
  /** ソースの入手先。1 つ以上ある。 */
  sources: readonly string[];
  /** パッケージ URL（purl）。 */
  purl: string;
}>;

/** 配信するファイルの 1 つ。 */
type FileEntry = Readonly<{
  /** `/images/` からの相対パス。 */
  path: string;
  size: number;
  sha256: string;
}>;

/** 起点 JSON のカーネルの項目。Brotli 済みのファイルのサイズとハッシュに、展開後のものを添える。 */
export type KernelEntry = FileEntry &
  Readonly<{
    contentEncoding: "br";
    contentType: "application/wasm";
    rawSize: number;
    rawSha256: string;
  }>;

/** 起点 JSON `node/<material-id>.json` の中身。 */
type NodeManifest = Readonly<{
  schemaVersion: 1;
  materialId: string;
  osId: string;
  nmId: string;
  unkernelVersion: string;
  os: FileEntry;
  nm: FileEntry;
  kernel: KernelEntry;
  /** 各 ID の隣に置く NOTICE.md と sbom.json のパス。 */
  notice: Readonly<{ os: string; nm: string; kernel: string }>;
  sbom: Readonly<{ os: string; nm: string; kernel: string }>;
}>;

const SHA_PREFIX_LENGTH = 8;
const ID_PART = /^[a-z0-9]+(?:[.+_-][a-z0-9]+)*$/;
const SEGMENT = /^[A-Za-z0-9]+(?:[._+~-][A-Za-z0-9]+)*$/;
const COPYLEFT = /(?:^|[\s(])(?:A|L)?GPL-/;
const ALPINE_PURL_NAMESPACE = "pkg:apk/alpine";

/** バイト列の SHA-256 を 16 進で返す。 */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** 版の文字列を、ID に使える小文字の文字列にそろえる。使える文字が残らないときは null を返す。 */
function slug(value: string): string | null {
  const text = value
    .toLowerCase()
    .replace(/[^a-z0-9.+_-]+/g, "-")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
  return ID_PART.test(text) ? text : null;
}

/**
 * OS のイメージの ID `<版>-<SHA-256 の先頭 8 桁>` を作る。
 *
 * @param version 元の版（例: nodejs のパッケージの版）
 * @param sha256 イメージの SHA-256（16 進）
 */
export function computeOsId(version: string, sha256: string): Result<string> {
  const label = slug(version);
  if (label === null) return fail(`os-id の版に使える文字がない: ${version}`);
  if (!/^[0-9a-f]{64}$/.test(sha256)) return fail(`SHA-256 の形ではない: ${sha256}`);
  return ok(`${label}-${sha256.slice(0, SHA_PREFIX_LENGTH)}`);
}

/**
 * 教材のイメージの ID `<package-lock.json の SHA-256 の先頭 8 桁>-<イメージの SHA-256 の先頭 8 桁>` を作る。
 *
 * @param lockSha256 元の版にあたる package-lock.json の SHA-256（16 進）
 * @param imageSha256 イメージの SHA-256（16 進）
 */
export function computeNmId(lockSha256: string, imageSha256: string): Result<string> {
  for (const hash of [lockSha256, imageSha256]) {
    if (!/^[0-9a-f]{64}$/.test(hash)) return fail(`SHA-256 の形ではない: ${hash}`);
  }
  return ok(`${lockSha256.slice(0, SHA_PREFIX_LENGTH)}-${imageSha256.slice(0, SHA_PREFIX_LENGTH)}`);
}

/** 配信のパスの 1 区間として使える文字列か。 */
function isSegment(value: string): boolean {
  return SEGMENT.test(value);
}

/** 各ファイルの `/images/` からの相対パス。 */
export type ImagePaths = Readonly<{
  osDir: string;
  nmDir: string;
  kernelDir: string;
  os: string;
  nm: string;
  kernel: string;
  manifest: string;
  notice: Readonly<{ os: string; nm: string; kernel: string }>;
  sbom: Readonly<{ os: string; nm: string; kernel: string }>;
}>;

/**
 * 不変パスを決める。
 *
 * @param ids 教材の ID と、OS・教材・カーネルの版
 */
export function resolveImagePaths(
  ids: Readonly<{ materialId: string; osId: string; nmId: string; unkernelVersion: string }>,
): Result<ImagePaths> {
  for (const [label, value] of Object.entries(ids)) {
    if (!isSegment(value)) return fail(`パスの 1 区間にできない ${label}: ${value}`);
  }
  const osDir = `os/node/${ids.osId}`;
  const nmDir = `nm/${ids.materialId}/${ids.nmId}`;
  const kernelDir = `kernel/${ids.unkernelVersion}`;
  return ok({
    osDir,
    nmDir,
    kernelDir,
    os: `${osDir}/pruned.erofs`,
    nm: `${nmDir}/nm-pb.erofs`,
    kernel: `${kernelDir}/unkernel-smp.wasm`,
    manifest: `node/${ids.materialId}.json`,
    notice: {
      os: `${osDir}/NOTICE.md`,
      nm: `${nmDir}/NOTICE.md`,
      kernel: `${kernelDir}/NOTICE.md`,
    },
    sbom: { os: `${osDir}/sbom.json`, nm: `${nmDir}/sbom.json`, kernel: `${kernelDir}/sbom.json` },
  });
}

/** ファイルの内容から、パス、サイズ、SHA-256 の項目を作る。 */
export function describeFile(path: string, bytes: Uint8Array): FileEntry {
  return { path, size: bytes.byteLength, sha256: sha256Hex(bytes) };
}

/** 起点 JSON を作る。 */
export function buildManifest(
  input: Readonly<{
    materialId: string;
    osId: string;
    nmId: string;
    unkernelVersion: string;
    paths: ImagePaths;
    os: FileEntry;
    nm: FileEntry;
    kernel: KernelEntry;
  }>,
): NodeManifest {
  return {
    schemaVersion: 1,
    materialId: input.materialId,
    osId: input.osId,
    nmId: input.nmId,
    unkernelVersion: input.unkernelVersion,
    os: input.os,
    nm: input.nm,
    kernel: input.kernel,
    notice: input.paths.notice,
    sbom: input.paths.sbom,
  };
}

/** JSON を、キーの順を保ち末尾に改行を付けて文字列にする。 */
export function stringifyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** 部品を、種類、名前、版の順に並べる。 */
function sortComponents(components: readonly Component[]): Component[] {
  return [...components].sort(
    (a, b) =>
      a.origin.localeCompare(b.origin) ||
      a.name.localeCompare(b.name) ||
      a.version.localeCompare(b.version),
  );
}

/** SPDX の非推奨の識別子を、現行の識別子に直す。 */
export function normalizeLicense(license: string): string {
  return license
    .trim()
    .replace(/\b(A?GPL|LGPL)-(\d(?:\.\d)?)(?![\w.+-])/g, "$1-$2-only")
    .replace(/\b(A?GPL|LGPL)-(\d(?:\.\d)?)\+/g, "$1-$2-or-later")
    .replace(/\s+/g, " ");
}

/** 部品の欠落を調べる。名前、版、ライセンス、ソースの入手先のどれかが空なら失敗にする。 */
export function validateComponents(
  components: readonly Component[],
  required: readonly string[] = [],
): Result<readonly Component[]> {
  const problems: string[] = [];
  for (const c of components) {
    const id = `${c.origin}:${c.name || "(名前なし)"}`;
    if (c.name === "") problems.push(`${id}: 名前が空`);
    if (c.version === "") problems.push(`${id}: 版が空`);
    if (c.license === "") problems.push(`${id}: ライセンスが空`);
    if (c.sources.length === 0) problems.push(`${id}: ソースの入手先が空`);
  }
  const names = new Set(components.map((c) => c.name));
  for (const name of required) {
    if (!names.has(name)) problems.push(`必須の部品がない: ${name}`);
  }
  return problems.length === 0 ? ok(components) : fail(problems.join("\n"));
}

/** ライセンスがコピーレフト（GPL、LGPL、AGPL）を含むか。 */
export function isCopyleft(license: string): boolean {
  return COPYLEFT.test(license);
}

/** 部品の一覧に、GPL-2.0-only を持つものがあるか。 */
export function hasGpl2Only(components: readonly Component[]): boolean {
  return components.some((c) => /(?:^|[\s(])GPL-2\.0-only(?![\w.+-])/.test(c.license));
}

/** `npm:` の purl を作る。スコープの `@` は `%40` にする。 */
function npmPurl(name: string, version: string): string {
  return `pkg:npm/${name.replace(/^@/, "%40")}@${version}`;
}

/** 配信の対象ごとの見出し。 */
export type NoticeSubject = Readonly<{
  /** NOTICE.md の見出しに出す対象の名前。 */
  title: string;
  /** 対象の ID（os-id、nm-id、カーネルの版）。 */
  id: string;
  /** ソースの入手先の補足。 */
  sourceNotes: readonly string[];
}>;

/** NOTICE.md を作る。同じ入力から、いつも同じ文字列ができる。 */
export function renderNotice(subject: NoticeSubject, components: readonly Component[]): string {
  const sorted = sortComponents(components);
  const copyleft = sorted.filter((c) => isCopyleft(c.license));
  const cell = (text: string): string => text.replace(/\|/g, "\\|");
  const row = (c: Component): string =>
    `| ${cell(c.name)} | ${cell(c.version)} | ${cell(c.license)} | ${c.sources.map((s) => `<${s}>`).join(" ")} |`;
  const table = (list: readonly Component[]): string[] => [
    "| 名前 | 版 | ライセンス | ソースの入手先 |",
    "| --- | --- | --- | --- |",
    ...list.map(row),
  ];
  const lines = [
    `# NOTICE: ${subject.title}`,
    "",
    `ID: \`${subject.id}\``,
    "",
    "このイメージは、次の部品を、それぞれのライセンスで配る。",
    "ソースコードは、表の入手先から取得できる。",
    "",
    ...subject.sourceNotes.flatMap((note) => [`- ${note}`]),
    ...(subject.sourceNotes.length > 0 ? [""] : []),
    `部品は ${sorted.length} 件、そのうちコピーレフトのライセンスを含むものは ${copyleft.length} 件である。`,
    "",
  ];
  if (copyleft.length > 0)
    lines.push("## コピーレフトのライセンスを含む部品", "", ...table(copyleft), "");
  lines.push("## すべての部品", "", ...table(sorted), "");
  return lines.join("\n");
}

/** CycloneDX の license の項目。式は expression、単一の識別子は id にする。 */
function cdxLicense(license: string): Record<string, unknown> {
  return /[\s()]/.test(license) ? { expression: license } : { license: { id: license } };
}

/** 部品の入手先の種類。 */
const sourceReferenceType = (url: string): string =>
  url.includes("/aports/") || url.includes("kernel.org") ? "source-distribution" : "website";

/** CycloneDX 1.5 の sbom.json の中身を作る。時刻と乱数を使わず、同じ入力から同じ中身ができる。 */
export function buildSbom(
  subject: Readonly<{ name: string; version: string }>,
  components: readonly Component[],
): Record<string, unknown> {
  const sorted = sortComponents(components);
  const body = sorted.map((c) => ({
    type: c.origin === "kernel" ? "operating-system" : "library",
    "bom-ref": c.purl,
    name: c.name,
    version: c.version,
    purl: c.purl,
    licenses: [cdxLicense(c.license)],
    externalReferences: c.sources.map((url) => ({ type: sourceReferenceType(url), url })),
  }));
  const digest = sha256Hex(new TextEncoder().encode(JSON.stringify([subject, body])));
  const hex = digest.slice(0, 32);
  const serial = `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: serial,
    version: 1,
    metadata: { component: { type: "container", name: subject.name, version: subject.version } },
    components: body,
  };
}

/**
 * Alpine の `/lib/apk/db/installed` を部品に直す。
 *
 * 1 つのパッケージは空行で区切られ、`P:` が名前、`V:` が版、`L:` がライセンス、`U:` が元の配布元、`o:` が origin、`c:` が aports のコミット、`A:` が arch である。
 *
 * @param installed apk のデータベースの全文
 * @param release Alpine のリリース（例: `3.24`）。aports のコミットが無いときの検索の URL に使う
 */
export function parseApkInstalled(
  installed: string,
  release: string,
): Result<readonly Component[]> {
  const components: Component[] = [];
  for (const block of installed.split(/\n\s*\n/)) {
    const fields = new Map<string, string>();
    for (const line of block.split("\n")) {
      const match = /^([A-Za-z]):(.*)$/.exec(line);
      if (match?.[1] !== undefined && !fields.has(match[1]))
        fields.set(match[1], (match[2] ?? "").trim());
    }
    const name = fields.get("P");
    if (name === undefined) continue;
    const version = fields.get("V") ?? "";
    const commit = fields.get("c");
    const upstream = fields.get("U");
    const arch = fields.get("A");
    const aports = commit
      ? `https://gitlab.alpinelinux.org/alpine/aports/-/commit/${commit}`
      : `https://pkgs.alpinelinux.org/packages?name=${name}&branch=v${release}`;
    components.push({
      origin: "alpine",
      name,
      version,
      license: normalizeLicense(fields.get("L") ?? ""),
      sources: [...(upstream ? [upstream] : []), aports],
      purl: `${ALPINE_PURL_NAMESPACE}/${name}@${version}${arch ? `?arch=${arch}` : ""}`,
    });
  }
  return components.length === 0 ? fail("apk のデータベースにパッケージがない") : ok(components);
}

/** package-lock.json の `packages` の 1 項目のうち、使う項目。 */
type LockPackage = Readonly<{
  version?: unknown;
  license?: unknown;
  resolved?: unknown;
  link?: unknown;
}>;

/** 値が、キーを持つオブジェクトか。 */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** lockfileVersion 2 と 3 の `packages` のキー `node_modules/a/node_modules/@s/b` から、末尾のパッケージ名を取り出す。 */
function lockKeyName(key: string): string | null {
  const marker = "node_modules/";
  const at = key.lastIndexOf(marker);
  return at < 0 ? null : key.slice(at + marker.length);
}

/** ライセンスの欠けを埋める手段。パッケージのディレクトリ（`node_modules/foo`）から package.json の `license` を返す。 */
export type LicenseFallback = (key: string) => string | null;

/** 取り出す対象のパッケージか。インストールされていないものを除くための判定。 */
export type InstalledFilter = (key: string) => boolean;

/**
 * package-lock.json の本文から、`node_modules` の依存を部品に直す。
 *
 * @param lockText package-lock.json の全文
 * @param options installed はイメージにある依存だけに絞る（任意の依存で入らないものを除く）。fallback は lock にライセンスが無いときの代わり
 */
export function parseNpmLock(
  lockText: string,
  options: Readonly<{ installed?: InstalledFilter; fallback?: LicenseFallback }> = {},
): Result<readonly Component[]> {
  let data: unknown;
  try {
    data = JSON.parse(lockText);
  } catch {
    return fail("package-lock.json を JSON として読めない");
  }
  const packages = isRecord(data) ? data["packages"] : undefined;
  if (!isRecord(packages))
    return fail("package-lock.json に packages がない（lockfileVersion 2 以上が必要）");
  const components: Component[] = [];
  for (const [key, raw] of Object.entries(packages)) {
    const name = lockKeyName(key);
    if (name === null || !isRecord(raw)) continue;
    const pkg: LockPackage = raw;
    if (pkg.link === true) continue;
    if (options.installed && !options.installed(key)) continue;
    const version = typeof pkg.version === "string" ? pkg.version : "";
    const fromLock = typeof pkg.license === "string" ? pkg.license : null;
    const license = normalizeLicense(fromLock ?? options.fallback?.(key) ?? "");
    const resolved = typeof pkg.resolved === "string" ? pkg.resolved : "";
    components.push({
      origin: "npm",
      name,
      version,
      license,
      sources: [
        ...(resolved ? [resolved] : []),
        `https://www.npmjs.com/package/${name}/v/${version}`,
      ],
      purl: npmPurl(name, version),
    });
  }
  return components.length === 0 ? fail("package-lock.json に依存がない") : ok(components);
}

/** THIRD-PARTY.md の太字の部品名を含む行。`- **Linux** 7.3, GPL-2.0 (...)` の形。 */
const BULLET = /^- \*\*([^*]+)\*\*,?\s*(\d[\w.+-]*)?,?\s*([^(:]*?)(?:\s*\(|:|\.\s|\.$|$)/;

/**
 * unkernel の THIRD-PARTY.md から、カーネルのバンドルの部品（Linux、BusyBox）を取り出す。
 *
 * 見出し「The kernel bundle」の節の、太字で始まる箇条書きを読む。unkernel 自身は、版とソースのタグを添えて足す。
 *
 * @param text THIRD-PARTY.md の全文
 * @param unkernelVersion unkernel の版（リリースのタグから `v` を除いたもの）
 */
export function parseUnkernelThirdParty(
  text: string,
  unkernelVersion: string,
): Result<readonly Component[]> {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+The kernel bundle/i.test(line));
  if (start < 0) return fail("THIRD-PARTY.md に「The kernel bundle」の節がない");
  const end = lines.findIndex((line, i) => i > start && /^##\s/.test(line));
  const section = lines.slice(start + 1, end < 0 ? undefined : end);
  const tag = `https://github.com/pithings/unkernel/tree/v${unkernelVersion}`;
  const components: Component[] = [];
  const entries: string[] = [];
  for (const line of section) {
    if (line.startsWith("- **")) entries.push(line);
    else if (entries.length > 0 && /^\s+\S/.test(line))
      entries[entries.length - 1] += ` ${line.trim()}`;
  }
  for (const entry of entries) {
    const match = BULLET.exec(entry);
    const name = match?.[1]?.trim() ?? "";
    const version = match?.[2] ?? "";
    const license = normalizeLicense(match?.[3] ?? "");
    const upstream = /<(https?:\/\/[^>\s]+)>/.exec(entry)?.[1];
    const sources =
      name === "Linux"
        ? ["https://www.kernel.org/", tag]
        : name === "BusyBox"
          ? [
              "https://busybox.net",
              "https://gitlab.alpinelinux.org/alpine/aports/-/tree/master/main/busybox",
            ]
          : [...(upstream ? [upstream] : []), tag];
    components.push({
      origin: "kernel",
      name,
      version,
      license,
      sources,
      purl: `pkg:generic/${name.toLowerCase()}@${version}`,
    });
  }
  components.push({
    origin: "kernel",
    name: "unkernel",
    version: unkernelVersion,
    license: "GPL-2.0-or-later",
    sources: [tag],
    purl: `pkg:github/pithings/unkernel@v${unkernelVersion}`,
  });
  return ok(components);
}
