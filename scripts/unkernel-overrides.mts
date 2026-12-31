/**
 * 配布ファイルに無い著作権の表示とライセンスの文書を、上流で確かめた写し（unkernel-license-overrides/）から補う。
 *
 * overrides.json の 1 件は purl の 1 つに対応し、版が違う部品には当てない。
 * 文書の写しは上流のファイルのバイト列のままで置き、SHA-256 が合わないときは失敗にする。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "./unkernel-images.mts";
import type { Component } from "./unkernel-images.mts";
import type { ComponentEvidence, LicenseFile, UpstreamSource } from "./unkernel-licenses.mts";

/** overrides.json の文書の 1 件。`path` は overrides のディレクトリからの相対パス。 */
type OverrideFile = Readonly<{ name: string; path: string; url: string; sha256: string }>;

/** overrides.json の 1 件。 */
type OverrideEntry = Readonly<{
  purl: string;
  /** カーネルの部品だけが持つ。同じ版の部品でも、ほかの unkernel には当てない。 */
  unkernelVersion?: string;
  /** 取得元のコミット、タグ、パッケージの版。 */
  ref: string;
  copyrights?: readonly string[];
  /** 著作権の表示を、写しを置かないファイルから取ったときの、そのファイル名。 */
  copyrightFrom?: string;
  /** 表示が `copyrightFrom` の 1 ファイルのもので、部品の全部の表示でないとき true。 */
  representative?: boolean;
  /** 文書が、部品のライセンスの全部の全文でないとき true。共通の全文も併せて載せる。 */
  incomplete?: boolean;
  /** ソースの入手先の aports を、このコミットに固定する。 */
  aportsCommit?: string;
  /** 配布の tarball にコンパイル前のソースが無い部品の、上流の入手先。 */
  upstreamSource?: UpstreamSource;
  files?: readonly OverrideFile[];
}>;

/** 文書を読み、SHA-256 を確かめた後の 1 件。 */
export type Override = Omit<OverrideEntry, "files"> &
  Readonly<{ files: readonly LicenseFile[]; origins: readonly string[] }>;

/** overrides.json の外側の形を確かめる。1 件ずつの中身は、テストが実物を読んで確かめる。 */
function isOverrideList(data: unknown): data is Readonly<{ components: readonly OverrideEntry[] }> {
  return (
    typeof data === "object" &&
    data !== null &&
    "components" in data &&
    Array.isArray(data.components)
  );
}

/** overrides のディレクトリを読み、purl ごとの値にする。 */
export function readOverrides(dir: string): ReadonlyMap<string, Override> {
  const data: unknown = JSON.parse(readFileSync(join(dir, "overrides.json"), "utf8"));
  if (!isOverrideList(data)) throw new Error("overrides.json に components の配列がない");
  return new Map(
    data.components.map((entry) => {
      const files = (entry.files ?? []).map((file) => {
        const bytes = readFileSync(join(dir, file.path));
        if (sha256Hex(bytes) !== file.sha256)
          throw new Error(`上流の文書の写しの SHA-256 が合わない: ${file.path}`);
        const text = new TextDecoder("utf-8", { fatal: true })
          .decode(bytes)
          .replace(/\r\n?/g, "\n");
        return { name: file.name, text, complete: entry.incomplete !== true };
      });
      const origins = (entry.files ?? []).map(
        (file) => `${file.name}: <${file.url}>（${entry.ref}）`,
      );
      return [entry.purl, { ...entry, files, origins }] as const;
    }),
  );
}

/** 部品に当てる値を返す。unkernel の版の指定が合わないときは無い。 */
function overrideFor(
  overrides: ReadonlyMap<string, Override>,
  component: Component,
  unkernelVersion: string,
): Override | undefined {
  const found = overrides.get(component.purl);
  if (found?.unkernelVersion !== undefined && found.unkernelVersion !== unkernelVersion)
    return undefined;
  return found;
}

/** 配布ファイルから取れたものに、無いものだけを補う。 */
export function supplementEvidence(
  components: readonly Component[],
  evidence: ReadonlyMap<string, ComponentEvidence>,
  overrides: ReadonlyMap<string, Override>,
  unkernelVersion: string,
): ReadonlyMap<string, ComponentEvidence> {
  const result = new Map(evidence);
  for (const component of components) {
    const override = overrideFor(overrides, component, unkernelVersion);
    if (override === undefined) continue;
    const own = evidence.get(component.purl) ?? { copyrights: [], files: [] };
    const useFiles = own.files.length === 0 && override.files.length > 0;
    const from =
      own.copyrights.length === 0 && override.copyrightFrom !== undefined
        ? { file: override.copyrightFrom, ref: override.ref }
        : undefined;
    result.set(component.purl, {
      ...own,
      ...(override.upstreamSource ? { upstreamSource: override.upstreamSource } : {}),
      ...(from ? { [override.representative ? "representative" : "copyrightSource"]: from } : {}),
      copyrights: own.copyrights.length > 0 ? own.copyrights : (override.copyrights ?? []),
      files: useFiles ? override.files : own.files,
      origins: useFiles ? override.origins : [],
    });
  }
  return result;
}

/** 固定するコミットがある部品の、aports の入手先をブランチの先頭からそのコミットに替える。 */
export function pinAports(
  components: readonly Component[],
  overrides: ReadonlyMap<string, Override>,
  unkernelVersion: string,
): readonly Component[] {
  return components.map((component) => {
    const commit = overrideFor(overrides, component, unkernelVersion)?.aportsCommit;
    if (commit === undefined) return component;
    return {
      ...component,
      sources: component.sources.map((url) =>
        url.replace(/(\/alpine\/aports\/-\/tree\/)[^/]+/, `$1${commit}`),
      ),
    };
  });
}
