/** 作業ディレクトリと node_modules の 3 つのファイルの本文。読めないものは undefined である。 */
export type InstallInputs = {
  /** 作業ディレクトリの package.json。 */
  packageJson: string | undefined;
  /** 作業ディレクトリの package-lock.json。 */
  lock: string | undefined;
  /** 入っている依存の記録の node_modules/.package-lock.json。 */
  installedLock: string | undefined;
};

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseRecord = (text: string | undefined) => {
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

/** JSON の値が、キーの順を除いて同じか。 */
const sameJson = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  }
  if (!isRecord(a)) return a === b;
  if (!isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]))
  );
};

const packagesOf = (text: string | undefined) => {
  const packages = parseRecord(text)?.["packages"];
  return isRecord(packages) ? packages : undefined;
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
  // constraint: overrides と workspaces は、依存の宣言と lock の比較に現れないまま、入れる中身を変える
  if (Object.hasOwn(manifest, "overrides") || Object.hasOwn(manifest, "workspaces")) return false;
  const root = locked[""];
  if (!isRecord(root)) return false;
  // constraint: package.json だけを編集したときは、lock が古いままなので、宣言を lock の "" の項目と比べる
  if (!DEPENDENCY_SECTIONS.every((name) => sameJson(manifest[name] ?? {}, root[name] ?? {}))) {
    return false;
  }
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
