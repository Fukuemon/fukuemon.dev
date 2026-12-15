// build-docs-site.mjs が読み込む。agent-harness.json の docs_site のキーを読み、検証する。
// 依存を持たずに利用者のリポジトリで動かすため、Node.js 標準の JSON.parse() だけで読む。

/** 読めない形の設定ファイル。build-docs-site.mjs は終了コード 2 にする。 */
export class FormError extends Error {}

const PART_KEYS = ["path", "subpath", "build", "exclude"];

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * agent-harness.json の本文から docs_site を読んで返す。docs_site が無ければ undefined を返す。
 * JSON として読めないファイルと、ルートまたは docs_site がオブジェクトでないときは FormError を投げる。値の正しさは validateDocsSite が見る。
 */
export function readDocsSiteConfig(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new FormError(`agent-harness.json の JSON を読めない: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!isRecord(parsed)) throw new FormError("agent-harness.json: ルートは JSON オブジェクトで書く");
  if (!Object.hasOwn(parsed, "docs_site")) return undefined;
  const docsSite = parsed.docs_site;
  if (!isRecord(docsSite)) throw new FormError("agent-harness.json: docs_site は JSON オブジェクトで書く");
  return docsSite;
}

/**
 * docs_site の誤りを、人が読む文の配列で返す。schemas/agent-harness.schema.json の docs_site 定義に、サブパスの重なりの確認を足す。
 */
export function validateDocsSite(config) {
  const errors = [];
  for (const key of Object.keys(config ?? {})) if (!["parts", "tokens_css"].includes(key)) errors.push(`docs_site: 知らないキー ${key}`);
  if (config?.tokens_css !== undefined && !isRelativePath(config.tokens_css)) errors.push("docs_site.tokens_css: リポジトリの中の相対パスで書く");
  const parts = config?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return [...errors, "docs_site.parts: 1 つ以上の part の配列にする"];
  parts.forEach((p, i) => {
    const at = `docs_site.parts[${i}]`;
    if (!isRecord(p)) {
      errors.push(`${at}: JSON オブジェクトにする`);
      return;
    }
    for (const key of Object.keys(p)) if (!PART_KEYS.includes(key)) errors.push(`${at}: 知らないキー ${key}`);
    if (!isRelativePath(p.path)) errors.push(`${at}.path: リポジトリの中の相対パスで書く`);
    if (p.subpath !== "" && !isRelativePath(p.subpath)) errors.push(`${at}.subpath: 空の文字列か、出力の中の相対パスで書く`);
    if (p.build !== undefined && (typeof p.build !== "string" || !p.build)) errors.push(`${at}.build: コマンドの文字列にする`);
    if (p.exclude !== undefined && (!Array.isArray(p.exclude) || !p.exclude.every((x) => typeof x === "string" && x && !x.includes("/")))) {
      errors.push(`${at}.exclude: ファイル名の配列にする`);
    }
  });
  // ルートの part の下に置く part は許す。ルート以外の subpath どうしは、同じものも入れ子も拒む
  const subs = parts.map((p) => (isRecord(p) ? p.subpath : undefined)).filter((s) => typeof s === "string" && s !== "");
  subs.forEach((a, i) => {
    for (const b of subs.slice(i + 1)) if (nested(a, b) || nested(b, a)) errors.push(`docs_site.parts: subpath が重なる: "${a}" と "${b}"`);
  });
  if (parts.filter((p) => isRecord(p) && p.subpath === "").length > 1) errors.push("docs_site.parts: subpath が空の part は 1 つだけにする");
  return errors;
}

/** a が b と同じか、b の下のパスか。 */
export function nested(a, b) {
  return a === b || a.startsWith(`${b}/`);
}

/** 先頭と末尾の / がなく、空、.、.. の区切りを含まない相対パスか。 */
export function isRelativePath(p) {
  return typeof p === "string" && p !== "" && p.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}
