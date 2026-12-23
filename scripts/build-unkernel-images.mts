#!/usr/bin/env node
/**
 * 作成済みの pruned.erofs、nm-pb.erofs、カーネルの wasm から、配信の一式（不変パスのファイル、起点 JSON、NOTICE.md、sbom.json）を作る。
 *
 * erofs の作成は scripts/build-unkernel-erofs.sh が担う。このスクリプトは ID の決定、Brotli の圧縮、配置、ライセンス情報の生成を行う。
 * 配信のパスと JSON の形は packages/node-runtime/DesignDoc.md の「イメージの配信」に従う。NODE_COMPILE_CACHE は含めない。
 *
 * 使い方: node scripts/build-unkernel-images.mts --out <出力先> --material-id <教材の ID> --unkernel-version <版> \
 *   --pruned <pruned.erofs> --nm-pb <nm-pb.erofs> --kernel-wasm <unkernel-smp.wasm> --package-lock <package-lock.json> \
 *   --apk-installed <apk の installed> --third-party <THIRD-PARTY.md> --alpine-release <3.24> --node-modules <dir> [--require-nm <名前,名前>] [--allow-no-dependencies]
 *
 * --allow-no-dependencies は、依存が 0 件の教材の package-lock.json を受ける。付けないと、0 件は失敗にする。
 *
 * --package-lock と --node-modules は、build-nm-pb.sh が出力先に置いた package-lock.json と node_modules を渡す。
 * 教材のソースにある package-lock.json ではなく、イメージに焼いたときのものを使うことで、別の版の取り違えを防ぐ。
 *
 * 終了コード: 0 は成功、1 は入力の誤りかライセンス情報の欠落
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import {
  buildManifest,
  buildSbom,
  computeNmId,
  computeOsId,
  describeFile,
  hasGpl2Only,
  parseApkInstalled,
  parseNpmLock,
  parseUnkernelThirdParty,
  renderNotice,
  resolveImagePaths,
  sha256Hex,
  stringifyJson,
  validateComponents,
} from "./unkernel-images.mts";
import type { Component, KernelEntry, NoticeSubject, Result } from "./unkernel-images.mts";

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
): void {
  writeOut(root, `images/${paths.notice}`, renderNotice(subject, components));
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
    },
  });
  const missing = REQUIRED_OPTIONS.filter((key) => !values[key]);
  if (missing.length > 0)
    throw new Error(`必須の引数がない: ${missing.map((key) => `--${key}`).join(" ")}`);
  const opt = (key: (typeof REQUIRED_OPTIONS)[number]): string => values[key] ?? "";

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
  const kernelComponents = unwrap(
    parseUnkernelThirdParty(thirdParty, unkernelVersion, opt("alpine-release")),
    "THIRD-PARTY.md",
  );

  const requireNm = (values["require-nm"] ?? "").split(",").filter((name) => name !== "");
  unwrap(validateComponents(osComponents, OS_REQUIRED), "OS のライセンス情報の欠落");
  unwrap(validateComponents(npmComponents, requireNm), "node_modules のライセンス情報の欠落");
  unwrap(validateComponents(kernelComponents, KERNEL_REQUIRED), "カーネルのライセンス情報の欠落");
  if (!hasGpl2Only(kernelComponents))
    throw new Error("カーネルの部品に GPL-2.0-only が 1 件もない。入力のライセンス情報を確認する");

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
      sourceNotes: ["BusyBox と Alpine のパッケージのソースは、表の aports の場所にある。"],
    },
    { name: "pruned.erofs", version: osId },
    osComponents,
  );
  writeLicenseInfo(
    out,
    { notice: paths.notice.nm, sbom: paths.sbom.nm },
    {
      title: `node_modules（${materialId} / ${nmId}）`,
      id: nmId,
      sourceNotes: ["依存のソースは、表の resolved の URL（npm の tarball）にある。"],
    },
    { name: `nm-pb.erofs (${materialId})`, version: nmId },
    npmComponents,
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
