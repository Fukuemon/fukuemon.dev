/**
 * 設定ファイル agent-harness.json の docs_site のキーを読み、検証するモジュール。build-docs-site.mts が読み込む。
 *
 * 依存を持たずに利用者のリポジトリで動かすため、Node.js 標準の JSON.parse() と型ガードだけで判定する。
 */

/** 成功の値か、失敗の種類のどちらかを持つ戻り値。 */
export type Result<T, E> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; error: E }>;

/** 読めない形の設定ファイル。build-docs-site.mts は終了コード 2 にする。 */
export type FormError = Readonly<{ kind: "form-error"; message: string }>;

/** docs_site.parts の 1 つ。出力のディレクトリの subpath に並べるもの。 */
export type DocsSitePart = Readonly<{
  path: string;
  subpath: string;
  build?: string;
  exclude?: readonly string[];
}>;

/** 検証した docs_site。 */
export type DocsSiteConfig = Readonly<{
  parts: readonly DocsSitePart[];
  tokens_css?: string;
}>;

const DOCS_SITE_KEYS: readonly string[] = ["parts", "tokens_css"];
const PART_KEYS: readonly string[] = ["path", "subpath", "build", "exclude"];
const PARTS_REQUIRED = "docs_site.parts: 1 つ以上の part の配列にする";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const formError = (message: string): Result<never, FormError> => ({ ok: false, error: { kind: "form-error", message } });

/**
 * agent-harness.json の本文から docs_site を読んで返す。値の正しさは validateDocsSite が見る。
 *
 * @param text - agent-harness.json の全文
 * @returns docs_site の値。docs_site が無ければ undefined。JSON として読めないか、ルートか docs_site がオブジェクトでなければ form-error の失敗
 * @example
 * const read = readDocsSiteConfig(readFileSync("agent-harness.json", "utf8"));
 * if (read.ok) validateDocsSite(read.value);
 */
export function readDocsSiteConfig(text: string): Result<Record<string, unknown> | undefined, FormError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return formError(`agent-harness.json の JSON を読めない: ${errorMessage(error)}`);
  }
  if (!isRecord(parsed)) return formError("agent-harness.json: ルートは JSON オブジェクトで書く");
  if (!Object.hasOwn(parsed, "docs_site")) return { ok: true, value: undefined };
  const docsSite = parsed["docs_site"];
  if (!isRecord(docsSite)) return formError("agent-harness.json: docs_site は JSON オブジェクトで書く");
  return { ok: true, value: docsSite };
}

/**
 * docs_site を検証し、型の付いた設定に変える。統合 schema（schemas/agent-harness.schema.json）の docs_site 定義に、サブパスの重なりの確認を足す。
 *
 * @param config - readDocsSiteConfig が返した docs_site の値
 * @returns 検証した設定。誤りがあれば、人が読む文の配列を失敗として返す
 * @example
 * const checked = validateDocsSite({ parts: [{ path: "site", subpath: "" }] });
 * if (!checked.ok) console.error(checked.error.join("\n"));
 */
export function validateDocsSite(config: unknown): Result<DocsSiteConfig, readonly string[]> {
  if (!isRecord(config)) return { ok: false, error: [PARTS_REQUIRED] };
  const errors: string[] = [];
  for (const key of Object.keys(config)) if (!DOCS_SITE_KEYS.includes(key)) errors.push(`docs_site: 知らないキー ${key}`);
  const tokensCss = config["tokens_css"];
  if (tokensCss !== undefined && !isRelativePath(tokensCss)) errors.push("docs_site.tokens_css: リポジトリの中の相対パスで書く");
  const rawParts = config["parts"];
  if (!Array.isArray(rawParts) || rawParts.length === 0) return { ok: false, error: [...errors, PARTS_REQUIRED] };
  const parts = rawParts.flatMap((rawPart: unknown, i) => readPart(rawPart, `docs_site.parts[${i}]`, errors));
  errors.push(...subpathOverlaps(rawParts));
  if (errors.length > 0) return { ok: false, error: errors };
  return { ok: true, value: typeof tokensCss === "string" ? { parts, tokens_css: tokensCss } : { parts } };
}

/** subpath の重なりを文の配列で返す。ルートの part の下に置く part は許し、ルート以外の subpath どうしの同じものと入れ子、2 つ目のルートを拒む。 */
function subpathOverlaps(rawParts: readonly unknown[]): string[] {
  const errors: string[] = [];
  const subpaths = rawParts.flatMap((rawPart) => {
    const subpath = isRecord(rawPart) ? rawPart["subpath"] : undefined;
    return typeof subpath === "string" && subpath !== "" ? [subpath] : [];
  });
  subpaths.forEach((a, i) => {
    for (const b of subpaths.slice(i + 1)) if (nested(a, b) || nested(b, a)) errors.push(`docs_site.parts: subpath が重なる: "${a}" と "${b}"`);
  });
  if (rawParts.filter((rawPart) => isRecord(rawPart) && rawPart["subpath"] === "").length > 1) {
    errors.push("docs_site.parts: subpath が空の part は 1 つだけにする");
  }
  return errors;
}

/** part の誤りを errors に足し、誤りが無ければ型の付いた part を 1 つだけ持つ配列を返す。 */
function readPart(rawPart: unknown, at: string, errors: string[]): DocsSitePart[] {
  if (!isRecord(rawPart)) {
    errors.push(`${at}: JSON オブジェクトにする`);
    return [];
  }
  const before = errors.length;
  for (const key of Object.keys(rawPart)) if (!PART_KEYS.includes(key)) errors.push(`${at}: 知らないキー ${key}`);
  const { path, subpath, build, exclude } = rawPart;
  if (!isRelativePath(path)) errors.push(`${at}.path: リポジトリの中の相対パスで書く`);
  if (subpath !== "" && !isRelativePath(subpath)) errors.push(`${at}.subpath: 空の文字列か、出力の中の相対パスで書く`);
  if (build !== undefined && (typeof build !== "string" || build === "")) errors.push(`${at}.build: コマンドの文字列にする`);
  if (exclude !== undefined && !isFileNames(exclude)) errors.push(`${at}.exclude: ファイル名の配列にする`);
  if (errors.length > before || typeof path !== "string" || typeof subpath !== "string") return [];
  return [{
    path,
    subpath,
    ...(typeof build === "string" ? { build } : {}),
    ...(isFileNames(exclude) ? { exclude } : {}),
  }];
}

const isFileNames = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((name: unknown) => typeof name === "string" && name !== "" && !name.includes("/"));

/**
 * a が b と同じか、b の下のパスかを返す。
 *
 * @param a - 比べるパス。先頭と末尾に / の無い相対パス
 * @param b - 上位かもしれないパス。a と同じ形
 * @returns a が b と同じか b の下にあれば true
 * @example
 * nested("catalog/erd", "catalog"); // true
 * nested("catalogue", "catalog"); // false
 */
export function nested(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`);
}

/**
 * 先頭と末尾の / がなく、空、.、.. の区切りを含まない相対パスかを返す。
 *
 * @param value - 確かめる値。文字列でなければ false
 * @returns リポジトリの中の相対パスとして書けていれば true
 * @example
 * isRelativePath("docs/site"); // true
 * isRelativePath("../site"); // false
 */
export function isRelativePath(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}
