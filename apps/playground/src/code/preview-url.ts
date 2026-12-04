/** 待ち受けたポートのうち、読み替えに使う値。 */
type AssignedPort = { port: number; url: string };

/** ポートごとの状態を引く鍵。実装は、ポートが開くたびに一覧のオブジェクトを作り直すので、ポートと割り当ての URL の組にする。 */
export const portKey = (port: AssignedPort) => `${port.port} ${port.url}`;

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

/**
 * 欄に入れた文字列を、待ち受けているポートと開くパスに読み替える。
 * 待ち受けていないポート、localhost でない URL、解けない文字では undefined を返す。
 */
export function resolveNavigation<P extends AssignedPort>(
  input: string,
  ports: readonly P[],
): { port: P; path: string } | undefined {
  const target = parsePreviewInput(input);
  const port = target && ports.find((candidate) => candidate.port === target.port);
  if (target === undefined || port === undefined) return undefined;
  if (toAssignedUrl(port.url, target.path) === undefined) return undefined;
  return { port, path: target.path };
}

/** ポートごとの状態から、一覧に無いポートのものを落とす。サーバーを起動し直したときに、開いたパスが残らないためである。 */
export function keepOpenPorts<V>(
  state: ReadonlyMap<string, V>,
  ports: readonly AssignedPort[],
): ReadonlyMap<string, V> {
  const open = new Set(ports.map(portKey));
  return new Map([...state].filter(([key]) => open.has(key)));
}
