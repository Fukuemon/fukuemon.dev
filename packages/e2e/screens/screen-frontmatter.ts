/**
 * 画面の Markdown の frontmatter の行の読み方。
 * 仕様の解析（scripts/parse-screen-markdown.mts）と撮影のヘルパーの両方が使い、`kind` などの読み方を 1 か所にそろえる。
 * 撮影のヘルパーと一緒に利用者のリポジトリへコピーするので、Node.js の組み込みを import しない。
 */

/** frontmatter の 1 行を読んだ結果。値は前後の空白を除き、引用符は残す。 */
export type FrontmatterKeyValue = {
  key: string;
  rawValue: string;
};

/**
 * frontmatter の `key: value` の 1 行を読む。コロンの前後の空白は許す。読めなければ undefined を返す。
 *
 * @param raw - frontmatter の 1 行
 * @returns キーと値。`key: value` の形でなければ undefined
 * @example
 * parseFrontmatterKeyValue("kind : dialog") // => { key: "kind", rawValue: "dialog" }
 */
export function parseFrontmatterKeyValue(raw: string): FrontmatterKeyValue | undefined {
  const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*?)\s*$/.exec(raw);
  if (match?.[1] === undefined) return undefined;
  return { key: match[1], rawValue: match[2] ?? "" };
}

/**
 * 値を囲む二重引用符か一重引用符を外す。囲まれていなければ前後の空白だけを除く。
 *
 * @param raw - frontmatter の値
 * @returns 引用符を外した値
 * @example
 * unquoteScalar('"dialog"') // => "dialog"
 */
export function unquoteScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * HTML コメント（`<!--` から `-->` まで）の中身を、改行だけを残して消す。行の番号は変わらない。
 *
 * @param text - Markdown の全文
 * @returns コメントの中身を消した全文
 * @example
 * stripHtmlCommentsPreservingLines("a<!--\nkind: screen\n-->b") // => "a\n\nb"
 */
function stripHtmlCommentsPreservingLines(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\r\n]/g, ""));
}

/**
 * 画面の Markdown の frontmatter から `kind` の値を読む。frontmatter か `kind` の行が無いか、値が空なら undefined を返す。
 * frontmatter は、先頭の行から次に現れる行までの、前後の空白を除いて `---` の行で囲んだ範囲である。終わりの行が無ければ読まない。
 * `kind` の行が複数あれば、仕様の解析と同じく最後の空でない値を使う。
 * 仕様の解析と同じく、HTML コメントを先に除き、コメントの中の `kind` の行と `---` の行は読まない。
 *
 * @param markdown - 画面の Markdown の全文
 * @returns `kind` の値。読めなければ undefined
 * @example
 * readFrontmatterKind('---\nkind: "dialog"\n---\n') // => "dialog"
 */
export function readFrontmatterKind(markdown: string): string | undefined {
  const lines = stripHtmlCommentsPreservingLines(markdown).split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return undefined;
  let kind: string | undefined;
  for (const raw of lines.slice(1)) {
    if (raw.trim() === "---") return kind;
    const entry = parseFrontmatterKeyValue(raw);
    if (entry?.key === "kind" && entry.rawValue.length > 0) kind = unquoteScalar(entry.rawValue);
  }
  return undefined;
}
