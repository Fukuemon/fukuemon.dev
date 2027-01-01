#!/usr/bin/env node
/**
 * 作成済みの pruned.erofs、nm-pb.erofs、カーネルの wasm から、配信の一式（不変パスのファイル、起点 JSON、NOTICE.md、sbom.json）を作る。
 *
 * erofs の作成は scripts/build-unkernel-erofs.sh が担う。このスクリプトは ID の決定、Brotli の圧縮、配置、ライセンス情報の生成を行う。
 * 配信のパスと JSON の形は apps/runtime-images/DesignDoc.md の Structure and Flow と Constraints に従う。NODE_COMPILE_CACHE は含めない。
 *
 * 使い方: node scripts/build-unkernel-images.mts --out <出力先> --material-id <教材の ID> --unkernel-version <版> \
 *   --pruned <pruned.erofs> --nm-pb <nm-pb.erofs> --kernel-wasm <unkernel-smp.wasm> --package-lock <package-lock.json> \
 *   --apk-installed <apk の installed> --third-party <THIRD-PARTY.md> --alpine-release <3.24> --node-modules <dir> [--require-nm <名前,名前>] [--allow-no-dependencies] \
 *   [--os-licenses-dir <dir>] [--require-os-licenses <名前,名前>] [--kernel-licenses-dir <dir>]
 *
 * --material-id は、unkernel-materials.mts の listUnkernelMaterials() が返す ID だけを受ける。
 *
 * --os-licenses-dir は、`<dir>/<パッケージ名>/` に Alpine のパッケージから取ったライセンスの文書を置いたディレクトリである。
 * --require-os-licenses に渡した OS の部品は、--os-licenses-dir に文書が 1 件もないと失敗にする。
 * --kernel-licenses-dir は、unkernel の LICENSE、LICENSE-MIT があるディレクトリで、既定は --third-party と同じ場所である。
 *
 * --allow-no-dependencies は、依存が 0 件の教材の package-lock.json を受ける。付けないと、0 件は失敗にする。
 *
 * --package-lock と --node-modules は、build-nm-pb.sh が出力先に置いた package-lock.json と node_modules を渡す。
 * 教材のソースにある package-lock.json ではなく、イメージに焼いたときのものを使うことで、別の版の取り違えを防ぐ。
 *
 * 終了コード: 0 は成功、1 は入力の誤りかライセンス情報の欠落
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import {
  buildManifest,
  buildSbom,
  computeNmId,
  computeOsId,
  describeFile,
  hasGpl2Only,
  npmPackageKeys,
  parseApkInstalled,
  parseNpmLock,
  parseUnkernelThirdParty,
  resolveImagePaths,
  sha256Hex,
  stringifyJson,
  validateComponents,
} from "./unkernel-images.mts";
import type { Component, KernelEntry, NoticeSubject, Result } from "./unkernel-images.mts";
import { extractCopyrights, htmlToText, markdownPreamble } from "./unkernel-licenses.mts";
import { assertListedMaterial, listUnkernelMaterials } from "./unkernel-materials.mts";
import { readSources, renderNoticeFile } from "./unkernel-sources.mts";
import { pinAports, readOverrides, supplementEvidence } from "./unkernel-overrides.mts";
import type { ComponentEvidence, LicenseFile } from "./unkernel-licenses.mts";

const OVERRIDES_DIR = fileURLToPath(new URL("./unkernel-license-overrides/", import.meta.url));
const SOURCES_FILE = fileURLToPath(new URL("./unkernel-sources.json", import.meta.url));
const SCRIPTS_URL = "https://github.com/Fukuemon/fukuemon.dev/blob/HEAD/scripts/";
const ARGV_START = 2;
const EXIT_ERROR = 1;
const BROTLI_QUALITY = 11;
const BROTLI_LGWIN = 24;
const REQUIRED_OPTIONS = [
  "out",
  "material-id",
  "unkernel-version",
  "pruned",
  "nm-pb",
  "kernel-wasm",
  "package-lock",
  "apk-installed",
  "third-party",
  "alpine-release",
  "node-modules",
] as const;
const OS_REQUIRED = ["busybox", "nodejs", "npm"];
const KERNEL_REQUIRED = ["Linux", "BusyBox"];
const SPDX_DIR = fileURLToPath(new URL("./spdx-licenses/", import.meta.url));
const NPM_LICENSE_NAME = /^(?:licen[cs]e|copying)/i;
/** 部品に同梱された、第三者の表示の文書。 */
const NPM_THIRD_PARTY_NAME = /^(?:third-?party|notice)/i;
const NPM_README_NAME = /^readme/i;
/** `license.js` のような、文書でないファイル。 */
const SOURCE_NAME = /\.(?:[cm]?[jt]s|json)$/i;

/** NOTICE.md に足す、イメージの組み立てスクリプトの案内。 */
function scriptsNote(...names: readonly string[]): string {
  return `このイメージの組み立てスクリプト: ${names.map((name) => `<${SCRIPTS_URL}${name}>`).join("、")}`;
}

/** UTF-8 の文章を読み、改行を LF にそろえる。UTF-8 でないファイルは失敗にする。 */
function readText(file: string): string {
  return new TextDecoder("utf-8", { fatal: true })
    .decode(readFileSync(file))
    .replace(/\r\n?/g, "\n");
}

/** ディレクトリの直下のファイル名を、コードポイントの順で返す。ディレクトリがないときは空になる。 */
function fileNames(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

/** `spdx-licenses/<識別子>.txt` を、識別子ごとの全文にする。 */
function readStandardTexts(): ReadonlyMap<string, string> {
  return new Map(
    fileNames(SPDX_DIR).map((name) => [name.replace(/\.txt$/, ""), readText(join(SPDX_DIR, name))]),
  );
}

/** node_modules のパッケージのディレクトリから、ライセンスの文書と著作権の表示を取る。 */
function npmEvidence(dir: string): ComponentEvidence {
  const names = fileNames(dir).filter((name) => !SOURCE_NAME.test(name));
  const read = (name: string): LicenseFile => ({
    name,
    text: readText(join(dir, name)),
    complete: true,
  });
  const files = names.filter((name) => NPM_LICENSE_NAME.test(name)).map(read);
  // constraint: 第三者の著作権表示を部品自身の表示にしないため、extractCopyrights に渡さない
  const thirdParty = names.filter((name) => NPM_THIRD_PARTY_NAME.test(name)).map(read);
  const fromLicense = extractCopyrights(files.map((file) => file.text));
  const copyrights =
    fromLicense.length > 0
      ? fromLicense
      : extractCopyrights(
          names
            .filter((name) => NPM_README_NAME.test(name))
            .map((name) => readText(join(dir, name))),
        );
  return { copyrights, files, thirdParty };
}

/** OS のパッケージごとのディレクトリから、ライセンスの文書と著作権の表示を取る。HTML は文章にする。 */
function osEvidence(dir: string): ComponentEvidence {
  const files: LicenseFile[] = fileNames(dir).map((name) => {
    const html = /\.html?$/i.test(name);
    const text = readText(join(dir, name));
    return { name, text: html ? htmlToText(text) : text, complete: !html };
  });
  return { copyrights: extractCopyrights(files.map((file) => file.text)), files };
}

/** unkernel のディレクトリから、unkernel の全文と著作権の表示を取る。 */
function unkernelEvidence(dir: string, thirdParty: string): ComponentEvidence {
  const license = join(dir, "LICENSE");
  const mit = join(dir, "LICENSE-MIT");
  const header = extractCopyrights([markdownPreamble(thirdParty)]);
  return {
    copyrights: header.length > 0 || !existsSync(mit) ? header : extractCopyrights([readText(mit)]),
    files: existsSync(license)
      ? [{ name: "LICENSE", text: readText(license), complete: true }]
      : [],
  };
}

/** カンマ区切りの引数を、名前の一覧にする。 */
function nameList(value: string | undefined): string[] {
  return (value ?? "").split(",").filter((name) => name !== "");
}

/** 出力先へ、親のディレクトリごと書く。 */
function writeOut(root: string, relative: string, data: string | Uint8Array): void {
  const target = join(root, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
}

/** 不変パスへ書く。既に別の内容があるときは、上書きせずに失敗する。同じ内容なら何もしない。 */
function writeImmutable(root: string, relative: string, data: Uint8Array): void {
  const target = join(root, relative);
  if (existsSync(target) && sha256Hex(readFileSync(target)) !== sha256Hex(data))
    throw new Error(
      `不変パスに別の内容のファイルがある。版を上げるか、出力先を空にする: ${relative}`,
    );
  writeOut(root, relative, data);
}

/** 失敗なら例外を投げ、成功なら値を返す。CLI の入力の誤りを 1 か所で扱うための関数。 */
function unwrap<T>(result: Result<T>, context: string): T {
  if (!result.ok) throw new Error(`${context}:\n${result.error}`);
  return result.value;
}

/** NOTICE.md と sbom.json を、ID の隣に書く。 */
function writeLicenseInfo(
  root: string,
  paths: Readonly<{ notice: string; sbom: string }>,
  subject: NoticeSubject,
  bomSubject: Readonly<{ name: string; version: string }>,
  components: readonly Component[],
  evidence: ReadonlyMap<string, ComponentEvidence>,
  unkernelVersion: string,
): void {
  const notice = unwrap(
    renderNoticeFile(subject, components, evidence, readStandardTexts(), {
      groups: readSources(SOURCES_FILE),
      unkernelVersion,
    }),
    `${subject.title} のライセンス全文`,
  );
  writeOut(root, `images/${paths.notice}`, notice);
  writeOut(root, `images/${paths.sbom}`, stringifyJson(buildSbom(bomSubject, components)));
}

/** CLI の本体。成功したら起点 JSON を標準出力へ出す。 */
function run(argv: readonly string[]): void {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      out: { type: "string" },
      "material-id": { type: "string" },
      "unkernel-version": { type: "string" },
      pruned: { type: "string" },
      "nm-pb": { type: "string" },
      "kernel-wasm": { type: "string" },
      "package-lock": { type: "string" },
      "apk-installed": { type: "string" },
      "third-party": { type: "string" },
      "alpine-release": { type: "string" },
      "node-modules": { type: "string" },
      "require-nm": { type: "string" },
      "allow-no-dependencies": { type: "boolean" },
      "os-licenses-dir": { type: "string" },
      "require-os-licenses": { type: "string" },
      "kernel-licenses-dir": { type: "string" },
    },
  });
  const missing = REQUIRED_OPTIONS.filter((key) => !values[key]);
  if (missing.length > 0)
    throw new Error(`必須の引数がない: ${missing.map((key) => `--${key}`).join(" ")}`);
  const opt = (key: (typeof REQUIRED_OPTIONS)[number]): string => values[key] ?? "";
  assertListedMaterial(listUnkernelMaterials(), opt("material-id"));

  const prunedBytes = readFileSync(opt("pruned"));
  const nmBytes = readFileSync(opt("nm-pb"));
  const wasmBytes = readFileSync(opt("kernel-wasm"));
  const lockBytes = readFileSync(opt("package-lock"));
  const apkText = readFileSync(opt("apk-installed"), "utf8");
  const thirdParty = readFileSync(opt("third-party"), "utf8");
  const unkernelVersion = opt("unkernel-version");
  const materialId = opt("material-id");

  const osComponents = unwrap(
    parseApkInstalled(apkText, opt("alpine-release")),
    "apk のデータベース",
  );
  const osVersion = osComponents.find((c) => c.name === "nodejs")?.version ?? "";
  const osId = unwrap(computeOsId(`node-${osVersion}`, sha256Hex(prunedBytes)), "os-id");
  const nmId = unwrap(computeNmId(sha256Hex(lockBytes), sha256Hex(nmBytes)), "nm-id");
  const paths = unwrap(
    resolveImagePaths({ materialId, osId, nmId, unkernelVersion }),
    "配信のパス",
  );

  const modulesDir = opt("node-modules");
  const manifestOf = (key: string): string =>
    join(modulesDir, key.replace(/^node_modules\//, ""), "package.json");
  const npmComponents = unwrap(
    parseNpmLock(lockBytes.toString("utf8"), {
      allowNoDependencies: values["allow-no-dependencies"] === true,
      installed: (key) => existsSync(manifestOf(key)),
      fallback: (key) => {
        const file = manifestOf(key);
        if (!existsSync(file)) return null;
        const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
        const license =
          typeof parsed === "object" && parsed !== null && "license" in parsed
            ? parsed.license
            : null;
        return typeof license === "string" ? license : null;
      },
    }),
    "package-lock.json",
  );
  const overrides = readOverrides(OVERRIDES_DIR);
  const kernelComponents = pinAports(
    unwrap(
      parseUnkernelThirdParty(thirdParty, unkernelVersion, opt("alpine-release")),
      "THIRD-PARTY.md",
    ),
    overrides,
    unkernelVersion,
  );

  const requireNm = nameList(values["require-nm"]);
  unwrap(validateComponents(osComponents, OS_REQUIRED), "OS のライセンス情報の欠落");
  unwrap(validateComponents(npmComponents, requireNm), "node_modules のライセンス情報の欠落");
  unwrap(validateComponents(kernelComponents, KERNEL_REQUIRED), "カーネルのライセンス情報の欠落");
  if (!hasGpl2Only(kernelComponents))
    throw new Error("カーネルの部品に GPL-2.0-only が 1 件もない。入力のライセンス情報を確認する");

  const npmKeys = npmPackageKeys(lockBytes.toString("utf8"), (key) => existsSync(manifestOf(key)));
  const npmEvidences = new Map(
    [...npmKeys].map(([purl, key]) => [purl, npmEvidence(dirname(manifestOf(key)))] as const),
  );
  const osDir = values["os-licenses-dir"];
  const osEvidences = new Map(
    osDir === undefined
      ? []
      : osComponents.map((c) => [c.purl, osEvidence(join(osDir, c.name))] as const),
  );
  const unlicensed = nameList(values["require-os-licenses"]).filter(
    (name) => !osComponents.some((c) => c.name === name && osEvidences.get(c.purl)?.files.length),
  );
  if (unlicensed.length > 0)
    throw new Error(`OS の部品のライセンスの文書がない: ${unlicensed.join("、")}`);
  const kernelDir = values["kernel-licenses-dir"] ?? dirname(opt("third-party"));
  const kernelEvidences = new Map(
    kernelComponents
      .filter((c) => c.name === "unkernel")
      .map((c) => [c.purl, unkernelEvidence(kernelDir, thirdParty)] as const),
  );

  const supplement = (
    components: readonly Component[],
    evidence: ReadonlyMap<string, ComponentEvidence>,
  ): ReadonlyMap<string, ComponentEvidence> =>
    supplementEvidence(components, evidence, overrides, unkernelVersion);

  const out = opt("out");
  const compressed = brotliCompressSync(wasmBytes, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
      [constants.BROTLI_PARAM_LGWIN]: BROTLI_LGWIN,
      [constants.BROTLI_PARAM_SIZE_HINT]: wasmBytes.byteLength,
    },
  });
  // constraint: Brotli の出力は Node の版で変わりうるので、既存のカーネルは展開した内容で比べる
  const kernelTarget = join(out, `images/${paths.kernel}`);
  const brotli =
    existsSync(kernelTarget) &&
    sha256Hex(brotliDecompressSync(readFileSync(kernelTarget))) === sha256Hex(wasmBytes)
      ? readFileSync(kernelTarget)
      : compressed;
  const raw = describeFile(paths.kernel, wasmBytes);
  const kernel: KernelEntry = {
    ...describeFile(paths.kernel, brotli),
    contentEncoding: "br",
    contentType: "application/wasm",
    rawSize: raw.size,
    rawSha256: raw.sha256,
  };

  writeImmutable(out, `images/${paths.os}`, prunedBytes);
  writeImmutable(out, `images/${paths.nm}`, nmBytes);
  writeImmutable(out, `images/${paths.kernel}`, brotli);
  writeLicenseInfo(
    out,
    { notice: paths.notice.os, sbom: paths.sbom.os },
    {
      title: `OS（${osId}）`,
      id: osId,
      sourceNotes: [
        "BusyBox と Alpine のパッケージのソースは、表の aports の場所にある。",
        scriptsNote("build-unkernel-erofs.sh", "unkernel-erofs/build-pruned.sh"),
      ],
    },
    { name: "pruned.erofs", version: osId },
    osComponents,
    supplement(osComponents, osEvidences),
    unkernelVersion,
  );
  writeLicenseInfo(
    out,
    { notice: paths.notice.nm, sbom: paths.sbom.nm },
    {
      title: `node_modules（${materialId} / ${nmId}）`,
      id: nmId,
      sourceNotes: [
        "依存のソースは、表の resolved の URL（npm の tarball）にある。",
        scriptsNote("build-unkernel-erofs.sh", "unkernel-erofs/build-nm-pb.sh"),
      ],
    },
    { name: `nm-pb.erofs (${materialId})`, version: nmId },
    npmComponents,
    supplement(npmComponents, npmEvidences),
    unkernelVersion,
  );
  writeLicenseInfo(
    out,
    { notice: paths.notice.kernel, sbom: paths.sbom.kernel },
    {
      title: `カーネル（unkernel ${unkernelVersion}）`,
      id: unkernelVersion,
      sourceNotes: [
        `unkernel のソースのタグ: https://github.com/pithings/unkernel/tree/v${unkernelVersion}`,
      ],
    },
    { name: "unkernel-smp.wasm", version: unkernelVersion },
    kernelComponents,
    supplement(kernelComponents, kernelEvidences),
    unkernelVersion,
  );

  const manifest = buildManifest({
    materialId,
    osId,
    nmId,
    unkernelVersion,
    paths,
    os: describeFile(paths.os, prunedBytes),
    nm: describeFile(paths.nm, nmBytes),
    kernel,
  });
  writeOut(out, `images/${paths.manifest}`, stringifyJson(manifest));
  console.log(stringifyJson(manifest));
}

try {
  run(process.argv.slice(ARGV_START));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_ERROR;
}
