#!/usr/bin/env node
/**
 * 設定ファイル agent-harness.json の docs_site.parts に並べたもの（文書のサイト、カタログ、図のビルドの出力）を、1 つの出力のディレクトリのサブパスに並べる。
 *
 * リポジトリのルートで実行する。出力のディレクトリは、Git で追跡しない、組み立ての出力だけのディレクトリにする。並べる前に消す。
 *
 * 使い方: node scripts/build-docs-site.mts --out <出力のディレクトリ> [--build] [--project <agent-harness.json>]
 * - --build を付けると、並べる前に各 part の build のコマンドをリポジトリのルートで実行する。
 *
 * 終了コード: 0 は並べた、1 は並べるものがないかほかの part の出力とぶつかる、2 は引数か --out か値の誤り、設定ファイル（agent-harness.json）が読めないか読めない形、Git のリポジトリのルートでない、build のコマンドが失敗した
 */
import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { execFileSync, execSync } from "node:child_process";
import { isRelativePath, nested, readDocsSiteConfig, validateDocsSite } from "./read-docs-site-config.mts";
import type { DocsSitePart, Result } from "./read-docs-site-config.mts";

const ARGV_START = 2;
const EXIT_REPORTED = 1;
const EXIT_USAGE = 2;

/** 終了コードと、標準エラーに出す文。 */
type Failure = Readonly<{ code: typeof EXIT_REPORTED | typeof EXIT_USAGE; message: string }>;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const failure = (code: Failure["code"], message: string): Result<never, Failure> => ({ ok: false, error: { code, message } });

/**
 * CLI の起点。設定を読んで検証し、出力先を確かめ、--build があれば build のコマンドを実行してから、parts を出力のディレクトリに並べる。
 *
 * @returns 終了コード
 */
function main(): number {
  const result = build(process.argv.slice(ARGV_START), process.cwd());
  if (result.ok) {
    console.log(result.value);
    return 0;
  }
  console.error(result.error.message);
  return result.error.code;
}

/** 引数とリポジトリのルートから parts を並べ、標準出力に出す文を返す。 */
function build(args: readonly string[], root: string): Result<string, Failure> {
  const option = (name: string): Result<string | undefined, Failure> => {
    const i = args.indexOf(name);
    if (i === -1) return { ok: true, value: undefined };
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) return failure(EXIT_USAGE, `${name} に値を渡す`);
    return { ok: true, value };
  };
  const out = option("--out");
  if (!out.ok) return out;
  const project = option("--project");
  if (!project.ok) return project;
  const outArg = out.value;
  const projectPath = resolve(root, project.value ?? "agent-harness.json");

  if (outArg === undefined || outArg === "") return failure(EXIT_USAGE, "--out に出力のディレクトリを渡す");
  const outChecked = checkOut(root, outArg);
  if (!outChecked.ok) return outChecked;

  const parts = readParts(projectPath, outArg);
  if (!parts.ok) return parts;

  let tracked: string;
  try {
    tracked = execFileSync("git", ["ls-files", "--", outArg], { cwd: root, encoding: "utf8" }).trim();
  } catch (error) {
    return failure(EXIT_USAGE, `Git のリポジトリのルートで実行する: ${errorMessage(error)}`);
  }
  if (tracked) return failure(EXIT_USAGE, `--out の ${outArg} に Git で追跡しているファイルがある。組み立ての出力だけのディレクトリにする`);

  if (args.includes("--build")) {
    const built = runBuilds(root, parts.value);
    if (!built.ok) return built;
  }

  const missing = parts.value.filter((p) => !existsSync(join(root, p.path)));
  if (missing.length > 0) {
    return failure(EXIT_REPORTED, missing.map((p) => `${p.path} がない。${p.build ? `先に ${p.build} を実行する` : "先にビルドの出力を作る"}`).join("\n"));
  }

  const copied = copyParts(root, outArg, parts.value);
  if (!copied.ok) return copied;
  return { ok: true, value: `${outArg} に並べた:\n${parts.value.map((p) => `  /${p.subpath ? `${p.subpath}/` : ""} <- ${p.path}`).join("\n")}` };
}

/** --out がリポジトリの中の相対パスで、.git を含まず、途中にシンボリックリンクが無いことを確かめる。重なりと追跡の確認はパスの文字列で行うので、リンクをたどる出力先は拒む。 */
function checkOut(root: string, outArg: string): Result<undefined, Failure> {
  if (!isRelativePath(outArg) || outArg.split("/").includes(".git")) {
    return failure(EXIT_USAGE, `--out はリポジトリの中の相対パスで書き、.git を含めない: ${outArg}`);
  }
  const segments = outArg.split("/");
  for (let i = 1; i <= segments.length; i++) {
    const prefix = segments.slice(0, i).join("/");
    if (lstatSync(join(root, prefix), { throwIfNoEntry: false })?.isSymbolicLink()) {
      return failure(EXIT_USAGE, `--out の ${prefix} がシンボリックリンクである。リンクをたどらないパスにする`);
    }
  }
  return { ok: true, value: undefined };
}

/** 設定ファイルの docs_site を読んで検証し、--out と重なる part が無いことを確かめる。 */
function readParts(projectPath: string, outArg: string): Result<readonly DocsSitePart[], Failure> {
  let text: string;
  try {
    text = readFileSync(projectPath, "utf8");
  } catch (error) {
    return failure(EXIT_USAGE, `読めない: ${projectPath}\n${errorMessage(error)}`);
  }
  const read = readDocsSiteConfig(text);
  if (!read.ok) return failure(EXIT_USAGE, read.error.message);
  const checked = validateDocsSite(read.value);
  const errors = checked.ok
    ? checked.value.parts
      .filter((p) => nested(p.path, outArg) || nested(outArg, p.path))
      .map((p) => `${p.path}: --out の ${outArg} と重なる。出力のディレクトリは並べる前に消す`)
    : checked.error;
  if (!checked.ok || errors.length > 0) {
    return failure(EXIT_USAGE, `docs_site が不正: ${projectPath}\n${errors.map((e) => `  ${e}`).join("\n")}`);
  }
  return { ok: true, value: checked.value.parts };
}

/** build を持つ part のコマンドを、並べた順にリポジトリのルートで実行する。 */
function runBuilds(root: string, parts: readonly DocsSitePart[]): Result<undefined, Failure> {
  for (const { build: command } of parts) {
    if (!command) continue;
    console.log(`> ${command}`);
    try {
      execSync(command, { cwd: root, stdio: "inherit" });
    } catch {
      return failure(EXIT_USAGE, `build のコマンドが失敗した: ${command}`);
    }
  }
  return { ok: true, value: undefined };
}

/** 出力のディレクトリを消し、各 part をサブパスへ写す。ほかの part の出力とファイルがぶつかれば失敗にする。 */
function copyParts(root: string, outArg: string, parts: readonly DocsSitePart[]): Result<undefined, Failure> {
  const out = join(root, outArg);
  rmSync(out, { recursive: true, force: true });
  for (const { path, subpath, exclude = [] } of parts) {
    try {
      mergeCopy(join(root, path), join(out, subpath), exclude);
    } catch (error) {
      return failure(EXIT_REPORTED, `${path} を /${subpath} にコピーできない。ほかの part の出力とファイルがぶつかる: ${errorMessage(error)}`);
    }
  }
  return { ok: true, value: undefined };
}

/**
 * source を dest へ写す。dest にディレクトリが既にあれば、中へ降りてエントリごとに混ぜる。名前が exclude にあるエントリは写さない。
 *
 * @throws 同じ名前のファイルが既にあるか、ファイルとディレクトリの種別がぶつかるか、どちらかがシンボリックリンクのとき
 */
function mergeCopy(source: string, dest: string, exclude: readonly string[]): void {
  // constraint: Linux の cpSync は、既にあるディレクトリを宛先にすると、中にぶつかるファイルが無くても EEXIST で失敗する（Node 24、macOS では通る）
  const destStat = lstatSync(dest, { throwIfNoEntry: false });
  if (destStat === undefined) {
    cpSync(source, dest, {
      recursive: true,
      force: false,
      errorOnExist: true,
      filter: (src) => src === source || !exclude.includes(basename(src)),
    });
    return;
  }
  const sourceStat = lstatSync(source);
  if (sourceStat.isSymbolicLink() || destStat.isSymbolicLink()) throw new Error(`シンボリックリンクがぶつかる: ${dest}`);
  if (!sourceStat.isDirectory() || !destStat.isDirectory()) {
    throw new Error(sourceStat.isDirectory() || destStat.isDirectory() ? `ファイルとディレクトリがぶつかる: ${dest}` : `同じ名前のファイルがある: ${dest}`);
  }
  for (const name of readdirSync(source)) {
    if (!exclude.includes(name)) mergeCopy(join(source, name), join(dest, name), exclude);
  }
}

process.exitCode = main();
