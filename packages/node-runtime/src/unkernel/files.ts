import { type BackendFiles, type DirectoryItem, PathNotFoundError } from "../backend";
import { execChecked, type Vm } from "./vm";

/** `find` の出力で、名前の前に置く種別の 1 文字と区切りの長さ */
const KIND_FIELD_LENGTH = 2;

/** ゲスト仮想マシン内で訪問者のファイルを置く作業ディレクトリの絶対パス。 */
export const WORK_DIRECTORY = "/work";

const absolute = (path: string) => (path === "" ? WORK_DIRECTORY : `${WORK_DIRECTORY}/${path}`);

const KINDS: Partial<Record<string, DirectoryItem["kind"]>> = {
  d: "directory",
  f: "file",
  o: "other",
};

/**
 * `find` が種別の 1 文字と名前を並べた出力を読む。改行を含む名前は扱わない。
 *
 * @param output - `find` コマンドの標準出力文字列
 * @param directory - `find` に渡した検索対象ディレクトリの絶対パス
 * @returns 名前と種別（`directory`・`file`・`other`）の一覧
 */
export function parseFind(output: string, directory: string): DirectoryItem[] {
  return output.split("\n").flatMap((line) => {
    const kind = KINDS[line.slice(0, 1)];
    return kind === undefined
      ? []
      : [{ name: line.slice(KIND_FIELD_LENGTH + directory.length + 1), kind }];
  });
}

/** BusyBox の find には -printf が無いので、-exec echo で種別とパスを出す。 */
const FIND_ARGS = [
  ["-mindepth", "1", "-maxdepth", "1"],
  ["(", "-type", "d", "-exec", "echo", "d", "{}", ";", ")"],
  ["-o", "(", "-type", "f", "-exec", "echo", "f", "{}", ";", ")"],
  ["-o", "-exec", "echo", "o", "{}", ";"],
].flat();

const MISSING = /No such file or directory|nonexistent directory/i;

/** 失敗の行が、すべて「パスが無い」であるか。標準エラーが空のときは含めない。 */
const onlyMissing = (message: string) => {
  const lines = message.split("\n").filter((line) => line.trim() !== "");
  return lines.length > 0 && lines.every((line) => MISSING.test(line));
};

/** path を操作したコマンドの標準出力。パスが無い失敗は PathNotFoundError にする。 */
const outputOf = (result: Awaited<ReturnType<Vm["exec"]>>, path: string) => {
  if (result.exitCode === 0) return result.stdout;
  const message = new TextDecoder().decode(result.stderr);
  if (MISSING.test(message)) {
    throw new PathNotFoundError(`ENOENT: ${path}`);
  }
  throw new Error(message);
};

const run = async (vm: Vm, script: string, path: string, input?: string) =>
  outputOf(
    await vm.exec("sh", ["-c", script, "sh", path], input === undefined ? undefined : { input }),
    path,
  );

const TEST_DIRECTORY = 'test -d "$1" || { echo "No such file or directory" >&2; exit 1; }';

/**
 * ディレクトリの直下の一覧。find は、名前を読んだ後に子が消えると失敗し、残りの子を出力する。
 * ディレクトリが残っていれば、その出力を返す。PathNotFoundError にすると、残りの子まで無いものになる。
 */
async function listDirectory(vm: Vm, path: string): Promise<DirectoryItem[]> {
  await run(vm, TEST_DIRECTORY, path);
  const { exitCode, stdout, stderr } = await vm.exec("find", [path, ...FIND_ARGS]);
  if (exitCode !== 0) {
    const message = new TextDecoder().decode(stderr);
    if (!onlyMissing(message)) throw new Error(`find が失敗した（${exitCode}）: ${message}`);
    await run(vm, TEST_DIRECTORY, path);
  }
  return parseFind(new TextDecoder().decode(stdout), path);
}

/**
 * 仮想マシンの /work を、コマンドで操作する。onWrite は、書き込みの後に呼ぶ。watch は別のファイルが持つ。
 *
 * @param vm - コマンドを実行する仮想マシン
 * @param onWrite - 書き込み系操作の完了後に呼ぶコールバック
 * @returns `watch` を除くファイル操作の実装
 */
export function createFiles(vm: Vm, onWrite: () => void): Omit<BackendFiles, "watch"> {
  const changed = async (args: readonly string[]) => {
    const [file = "", ...rest] = args;
    await execChecked(vm, file, rest);
    onWrite();
  };
  return {
    list: (directory) => listDirectory(vm, absolute(directory)),
    readFile: (path) => run(vm, 'cat -- "$1"', absolute(path)),
    writeFile: async (path, contents) => {
      await run(vm, 'cat > "$1"', absolute(path), contents);
      onWrite();
    },
    mkdir: (path) => changed(["mkdir", "-p", "--", absolute(path)]),
    rename: (from, to) => changed(["mv", "--", absolute(from), absolute(to)]),
    remove: (path) => changed(["rm", "-rf", "--", absolute(path)]),
  };
}
