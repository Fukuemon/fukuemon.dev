import type { FileEntry } from "@fukuemon/node-runtime";

import {
  declaresLockedDependencies,
  isRecord,
  packagesOf,
  parseRecord,
  sameJson,
} from "../../../../domain/project/restore-lock.logic";

// constraint: npm はパッケージを入れ替える間、元のディレクトリを同じ階層の `.<名前>-<英数字 8 文字>` に移す（@npmcli/arborist の lib/retire-path.js）
const RETIRED_PACKAGE = /^node_modules\/(?:@[^/]+\/)?\.[^/]+-[A-Za-z0-9]{8}$/;

/** ツリーに、npm install が途中で残した退避先のディレクトリがあるかを返す。 */
export const hasRetiredPackage = (entries: readonly FileEntry[]): boolean =>
  entries.some(({ kind, path }) => kind === "directory" && RETIRED_PACKAGE.test(path));

/** 作業ディレクトリと node_modules の 3 つのファイルの本文。読めないものは undefined である。 */
export type InstallInputs = {
  /** 作業ディレクトリの package.json。 */
  packageJson: string | undefined;
  /** 作業ディレクトリの package-lock.json。 */
  lock: string | undefined;
  /** 入っている依存の記録の node_modules/.package-lock.json。 */
  installedLock: string | undefined;
};

/**
 * 入っている依存が、作業ディレクトリの package.json と package-lock.json のとおりかを返す。true のときは、自動の npm install を省ける
 * （apps/playground/adr/node-runtime-boot.md）。3 つのどれかが読めないか、JSON の形が違うときと、
 * package.json に overrides か workspaces があるときは false である。
 */
export function isInstallUpToDate({ packageJson, lock, installedLock }: InstallInputs): boolean {
  const manifest = parseRecord(packageJson);
  const locked = packagesOf(lock);
  const installed = packagesOf(installedLock);
  if (!manifest || !locked || !installed) return false;
  // constraint: package.json だけを編集したときは、lock が古いままなので、宣言を lock の "" の項目と比べる
  if (!declaresLockedDependencies(manifest, locked)) return false;
  if (
    !Object.entries(installed).every(
      ([path, entry]) => Object.hasOwn(locked, path) && sameJson(entry, locked[path]),
    )
  ) {
    return false;
  }
  // constraint: 入っていない項目は、ほかの OS と CPU 向けの optional だけを許す
  return Object.entries(locked).every(
    ([path, entry]) =>
      path === "" ||
      Object.hasOwn(installed, path) ||
      (isRecord(entry) && entry["optional"] === true),
  );
}
