const LOCK_PATH = "package-lock.json";

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

/** JSON の値がオブジェクトか。配列と null は含めない。 */
export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** text を JSON のオブジェクトとして読む。読めないときと、オブジェクトでないときは undefined である。 */
export const parseRecord = (text: string | undefined) => {
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

/** JSON の値が、キーの順を除いて同じか。 */
export const sameJson = (a: unknown, b: unknown): boolean => {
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

/** lock の "packages" の項目。読めないときは undefined である。 */
export const packagesOf = (text: string | undefined) => {
  const packages = parseRecord(text)?.["packages"];
  return isRecord(packages) ? packages : undefined;
};

/**
 * package.json の依存の宣言が、lock の "" の項目と同じか。
 * package.json に overrides か workspaces があるときは false である。
 */
export const declaresLockedDependencies = (
  manifest: Readonly<Record<string, unknown>>,
  packages: Readonly<Record<string, unknown>>,
): boolean => {
  // constraint: overrides と workspaces は、依存の宣言と lock の比較に現れないまま、入れる中身を変える
  if (Object.hasOwn(manifest, "overrides") || Object.hasOwn(manifest, "workspaces")) return false;
  const root = packages[""];
  return (
    isRecord(root) &&
    DEPENDENCY_SECTIONS.every((name) => sameJson(manifest[name] ?? {}, root[name] ?? {}))
  );
};

/**
 * files に package-lock.json というファイルもディレクトリも無く、依存の宣言が sample の lock と同じときは、sample の lock を足したファイルを返す。
 * それ以外は files をそのまま返す。
 */
export function restoreLock(
  files: Readonly<Record<string, string>>,
  sample: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const lock = sample[LOCK_PATH];
  const occupied = Object.keys(files).some(
    (path) => path === LOCK_PATH || path.startsWith(`${LOCK_PATH}/`),
  );
  if (occupied || lock === undefined) return files;
  const manifest = parseRecord(files["package.json"]);
  const packages = packagesOf(lock);
  if (!manifest || !packages || !declaresLockedDependencies(manifest, packages)) return files;
  return { ...files, [LOCK_PATH]: lock };
}
