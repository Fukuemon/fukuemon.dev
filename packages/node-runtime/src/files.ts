import { type BackendFiles, type DirectoryItem, PathNotFoundError } from "./backend";
import { createStore } from "./store";
import {
  type FileContents,
  type FileEntry,
  type NodeRuntime,
  type ReadAllOptions,
  ReadLimitError,
} from "./types";

const NODE_MODULES = "node_modules";

const join = (directory: string, name: string) =>
  directory === "" ? name : `${directory}/${name}`;

/**
 * node_modules の下は、パッケージのディレクトリ（`node_modules/<名前>` と `node_modules/@scope/<名前>`）までを読み、その中身を読まない。
 * 中身まで読むと、ツリーの項目が数千になるためである。
 */
function shouldDescend(path: string): boolean {
  const parts = path.split("/");
  const at = parts.lastIndexOf(NODE_MODULES);
  if (at === -1) return true;
  const rest = parts.slice(at + 1);
  if (rest.length === 0) return true;
  return rest.length === 1 && rest[0]?.startsWith("@") === true;
}

/**
 * ディレクトリを先に、それぞれを名前の順に並べた、作業ディレクトリの全体の一覧。
 * リンクは、指す先を開けるかを一覧の時点で分けられないので、ツリーではファイルとして出す。
 */
async function listTree(files: BackendFiles, directory = ""): Promise<FileEntry[]> {
  const items = [...(await files.list(directory))].sort(
    (a, b) =>
      Number(b.kind === "directory") - Number(a.kind === "directory") ||
      a.name.localeCompare(b.name),
  );
  const entries: FileEntry[] = [];
  for (const item of items) {
    const path = join(directory, item.name);
    entries.push({ path, kind: item.kind === "directory" ? "directory" : "file" });
    if (item.kind === "directory" && shouldDescend(path)) {
      entries.push(...(await listTree(files, path)));
    }
  }
  return entries;
}

/** NUL を含むものと、UTF-8 として正しくないものは、テキストとして読めないとみなす。 */
function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * パスの区切りの 1 つが、exclude の名前と一致するか。files.readAll は、当たるパスを読まない。
 *
 * @param path - `/` 区切りの相対パス
 * @param exclude - 除外するセグメント名の一覧
 * @returns いずれかの区切りが `exclude` に含まれれば true
 * @example
 * isExcludedPath("node_modules/pkg/index.js", ["node_modules", ".git"]); // => true
 */
export const isExcludedPath = (path: string, exclude: readonly string[]) =>
  path.split("/").some((segment) => exclude.includes(segment));

/**
 * files.readAll が同時に読むファイルとディレクトリの一覧の数の上限。
 * 並べて発行した読み込みは上限を超えても取り消せないため、ツリー全体で同時実行数を絞る。上限を超えた後に読み続けるのは、この数までになる。
 */
const READ_CONCURRENCY = 32;

/**
 * 作業ディレクトリのファイルをパスの順に全て読む。
 * 1 回ずつの往復を待つとファイルの数だけ待ち時間が積み重なるので、同時実行数を `READ_CONCURRENCY` に絞って並べて読む。
 */
function readAllFiles(
  files: BackendFiles,
  { exclude, maxBytes, limit }: ReadAllOptions,
): Promise<FileContents[]> {
  const count = { files: 0, bytes: 0 };
  /** 読めたファイルだけを数える。数は増えるだけなので、超えた後に一覧か読み込みを終えた枝は、ここで止まり、次の一覧と読み込みを始めない。 */
  const check = () => {
    if (limit && (count.files > limit.files || count.bytes > limit.bytes)) {
      throw new ReadLimitError();
    }
  };
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = async () => {
    if (active < READ_CONCURRENCY) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  };
  /** 枠は 1 回の呼び出しの間だけ持つ。子のディレクトリを読む間も持つと、深いツリーで枠が埋まって進まない。 */
  const limited = async <T>(operation: () => Promise<T>) => {
    await acquire();
    try {
      check();
      return await operation();
    } finally {
      release();
    }
  };
  /** ファイルとディレクトリは、一覧を読んだ後に消えたものだけを飛ばす。ほかの失敗で飛ばすと、読めなかった作業ディレクトリを読めた扱いにする (apps/playground/adr/restart-with-current-files.md)。 */
  const skipMissing =
    <T>(fallback: T) =>
    (error: unknown): T => {
      if (error instanceof PathNotFoundError) return fallback;
      throw error;
    };
  /** ファイルでもディレクトリでもない項目（シンボリックリンク）は、保存にも起動し直しにも使わないので、どのエラーでもスキップする。互いを指すリンクは ELOOP で失敗し続けるためである (apps/playground/adr/restart-with-current-files.md)。 */
  const readFile = (path: string, kind: DirectoryItem["kind"]) =>
    limited(() =>
      files.readFile(path).catch(kind === "other" ? () => undefined : skipMissing(undefined)),
    );
  const read = async (directory: string): Promise<FileContents[]> => {
    /** 作業ディレクトリそのものは、一覧を読んだ後に消えたものではないので、無ければ失敗させる。 */
    const listing = () =>
      directory === "" ? files.list(directory) : files.list(directory).catch(skipMissing([]));
    const items = [...(await limited(listing))]
      .filter((item) => !isExcludedPath(join(directory, item.name), exclude))
      .sort((a, b) => a.name.localeCompare(b.name));
    check();
    const entries = await Promise.all(
      items.map(async (item): Promise<FileContents[]> => {
        const path = join(directory, item.name);
        if (item.kind === "directory") return read(path);
        const bytes = await readFile(path, item.kind);
        if (!bytes) return [];
        count.files += 1;
        count.bytes += bytes.byteLength;
        check();
        return [
          {
            path,
            kind: item.kind,
            size: bytes.byteLength,
            text: bytes.byteLength > maxBytes ? null : decodeText(bytes),
          },
        ];
      }),
    );
    return entries.flat();
  };
  return read("");
}

const sameTree = (a: readonly FileEntry[], b: readonly FileEntry[]) =>
  a.length === b.length &&
  a.every((entry, i) => entry.path === b[i]?.path && entry.kind === b[i]?.kind);

/**
 * ファイルの操作と、ツリーの store。変更の通知を受けるたびにツリーを読み直す。
 * 読み直している間に通知が来たときは、終わってからもう 1 度だけ読み直す。
 *
 * @param files - バックエンドのファイル操作
 * @returns `NodeRuntime["files"]` の API と、監視と待機を終了する `dispose`
 */
export async function createFiles(
  files: BackendFiles,
): Promise<{ api: NodeRuntime["files"]; dispose: () => void }> {
  const tree = createStore<readonly FileEntry[]>(await listTree(files));
  const listeners = new Set<(paths: readonly string[]) => void>();
  let waiting: (() => void)[] = [];
  let reading: (() => void)[] = [];
  let running = false;
  let disposed = false;
  const settle = (waiters: (() => void)[]) => {
    for (const resolve of waiters) resolve();
  };

  /**
   * 呼んだ後に始まった 1 回の読み直しが終わると解決する。通知が続いても、ループの終わりを待たない。
   * 読み直しの失敗と購読者の例外は、ログに出して解決する。操作の成否は、操作そのものだけで決める。
   */
  const loop = async () => {
    running = true;
    while (waiting.length > 0 && !disposed) {
      reading = waiting;
      waiting = [];
      try {
        const next = await listTree(files);
        if (!disposed && !sameTree(next, tree.getSnapshot())) tree.set(next);
      } catch (error) {
        console.error("ファイルのツリーを読み直せない", error);
      }
      settle(reading);
      reading = [];
    }
    running = false;
  };

  /** node_modules のパッケージの中身の変更は、パッケージのディレクトリがツリーにあれば、ツリーを変えない。 */
  const changesTree = (path: string) => {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      const ancestor = parts.slice(0, i).join("/");
      if (!shouldDescend(ancestor)) {
        return !tree.getSnapshot().some((entry) => entry.path === ancestor);
      }
    }
    return true;
  };

  const refresh = () =>
    new Promise<void>((resolve) => {
      if (disposed) return resolve();
      waiting.push(resolve);
      if (!running) void loop();
    });

  const unwatch = files.watch((paths) => {
    if (paths.some(changesTree)) void refresh();
    for (const listener of listeners) listener(paths);
  });

  /** 操作の後は、通知を待たずに読み直す。通知が遅れても、ツリーに結果がすぐ出る。 */
  const thenRefresh =
    <A extends unknown[]>(operation: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      await operation(...args);
      await refresh();
    };

  const decoder = new TextDecoder();
  return {
    api: {
      tree,
      changes: {
        subscribe: (onChange) => {
          listeners.add(onChange);
          return () => listeners.delete(onChange);
        },
      },
      exists: async (path) => {
        const at = path.lastIndexOf("/");
        const items = await files.list(at === -1 ? "" : path.slice(0, at));
        const name = path.slice(at + 1);
        return items.some((item) => item.name === name);
      },
      read: async (path) => decoder.decode(await files.readFile(path)),
      readAll: (options) => readAllFiles(files, options),
      /** 既にあるファイルの中身を書いても、ツリーは変わらない。 */
      write: async (path, contents) => {
        const exists = tree.getSnapshot().some((entry) => entry.path === path);
        await (exists
          ? files.writeFile(path, contents)
          : thenRefresh(files.writeFile)(path, contents));
      },
      createDirectory: thenRefresh(files.mkdir),
      rename: thenRefresh(files.rename),
      remove: thenRefresh(files.remove),
    },
    /** 破棄した後の readdir が決着しなくても、待っている操作が終わるようにする。 */
    dispose: () => {
      disposed = true;
      settle([...reading, ...waiting]);
      reading = [];
      waiting = [];
      unwatch();
      listeners.clear();
    },
  };
}
