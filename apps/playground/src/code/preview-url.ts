/** プレビューの URL の欄から開く先。ポートの番号と、`/` で始まるパス（search と hash を含む）の組。 */
export type PreviewTarget = { port: number; path: string };

/** 割り当ての URL の、origin より後ろの部分。開いた直後のパスに使う。 */
export function initialPath(assignedUrl: string): string {
  const url = new URL(assignedUrl);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** 欄に出す文字列。割り当ての URL の代わりに `localhost:<ポート><パス>` の形で出す。 */
export function formatPreviewUrl({ port, path }: PreviewTarget): string {
  return `localhost:${port}${path}`;
}

/**
 * 欄に入れた文字列を、開く先に読み替える。`localhost:5173/a`、`http://localhost:5173/a`、`localhost:5173` を受ける。
 * ホストが localhost でポートを書いたものだけを受け、ほかは undefined を返す。
 */
export function parsePreviewInput(input: string): PreviewTarget | undefined {
  const text = input.trim();
  const head = /^(?:http:\/\/)?localhost:(\d{1,5})(?=[/?#]|$)/i.exec(text);
  if (head === null) return undefined;
  const port = Number(head[1]);
  if (port < 1 || port > 65_535) return undefined;
  const rest = text.slice(head[0].length);
  // constraint: rest は / ? # で始まるか空なので、localhost の後ろに付けてもホストは変わらない
  const withHost = `http://localhost${rest}`;
  if (!URL.canParse(withHost)) return undefined;
  const url = new URL(withHost);
  return { port, path: `${url.pathname}${url.search}${url.hash}` };
}

/**
 * 開く先を、そのポートの割り当ての URL に読み替える。
 * 割り当ての URL と別の origin になるときは undefined を返す。
 */
export function toAssignedUrl(assignedUrl: string, path: string): string | undefined {
  const origin = new URL(assignedUrl).origin;
  const resolved = `${origin}${path}`;
  if (!URL.canParse(resolved) || new URL(resolved).origin !== origin) return undefined;
  return resolved;
}
