/** 起点 JSON の検証と、ライセンスのページに出すリンクの組み立て。 */

const MATERIAL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** 配信のパスと版の 1 区間。`/` と `..` を含まない。 */
const SEGMENT = /^[A-Za-z0-9]+(?:[._+~-][A-Za-z0-9]+)*$/;

const UNKERNEL_SOURCE = "https://github.com/pithings/unkernel/tree/v";
/** Alpine の aports のリポジトリ。ライセンスのページで、ソースの入手先として示す。 */
export const ALPINE_SOURCE_URL = "https://gitlab.alpinelinux.org/alpine/aports";

/** URL の `material` が、教材の ID の形か。 */
export const isMaterialId = (value: string): boolean =>
  MATERIAL_ID.test(value) && !value.includes("..");

/** 画面に出すリンク。id は要素の ID の末尾にも使う。elementName は画面仕様書の構成要素の名前で、label と空白の有無が違うことがある。 */
export type LicenseLink = { id: string; label: string; elementName: string; href: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `/images/` からの相対パスで、ファイル名が fileName のものだけを返す。 */
function imagePath(value: unknown, fileName: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const segments = value.split("/");
  if (segments.pop() !== fileName) return undefined;
  return segments.every((segment) => SEGMENT.test(segment)) ? value : undefined;
}

const IMAGE_KINDS = [
  { key: "os", name: "OS", elementOwner: "OS の" },
  { key: "nm", name: "node_modules", elementOwner: "node_modules の" },
  { key: "kernel", name: "カーネル", elementOwner: "カーネルの" },
] as const;

const FILES = [
  { key: "notice", fileName: "NOTICE.md" },
  { key: "sbom", fileName: "sbom.json" },
] as const;

/**
 * 起点 JSON から、ライセンスとソースのリンクを組み立てる。
 * 形が違うとき、教材の ID が違うとき、配信のパスや版に使えない値があるときは undefined を返す。
 */
export function licenseLinks(
  manifest: unknown,
  materialId: string,
  runtimeImagesOrigin: string,
): LicenseLink[] | undefined {
  if (!isRecord(manifest) || manifest["materialId"] !== materialId) return undefined;
  const version = manifest["unkernelVersion"];
  if (manifest["schemaVersion"] !== 1) return undefined;
  if (typeof version !== "string" || !SEGMENT.test(version)) return undefined;
  const links: LicenseLink[] = [];
  for (const { key, name, elementOwner } of IMAGE_KINDS) {
    for (const file of FILES) {
      const group = manifest[file.key];
      const path = imagePath(isRecord(group) ? group[key] : undefined, file.fileName);
      if (path === undefined) return undefined;
      links.push({
        id: `${key}-${file.key}`,
        label: `${name} の ${file.fileName}`,
        elementName: `「${elementOwner} ${file.fileName}」リンク`,
        href: `${runtimeImagesOrigin}/images/${path}`,
      });
    }
  }
  return [
    ...links,
    {
      id: "unkernel-source",
      label: "unkernel のソース",
      elementName: "「unkernel のソース」リンク",
      href: `${UNKERNEL_SOURCE}${version}`,
    },
    {
      id: "alpine-source",
      label: "Alpine のソース",
      elementName: "「Alpine のソース」リンク",
      href: ALPINE_SOURCE_URL,
    },
  ];
}
