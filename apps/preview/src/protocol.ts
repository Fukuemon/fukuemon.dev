/**
 * プレビューの origin の中と、中継のページとツールのページの間のメッセージの形。
 * 契約は packages/node-runtime/DesignDoc.md の「中継のメッセージ」にある。
 */

/** Service Worker のスコープ。内側のプレビューの iframe は、この下の `<port>/` を開く。 */
export const SCOPE_PATH = "/__uk/";
/** Service Worker のスクリプトの URL。 */
export const SERVICE_WORKER_PATH = "/__uk/sw.js";
/** HTML の応答に足す、WebSocket を差し替えるスクリプトの URL。 */
export const WS_SHIM_PATH = "/__uk/ws-shim.js";
/** 中継のページのスクリプトの URL。 */
export const RELAY_SCRIPT_PATH = "/__relay.js";
/** プレビューのコンソールの記録の `type`。@fukuemon/node-runtime の PREVIEW_CONSOLE_MESSAGE と同じ値にする。 */
export const CONSOLE_MESSAGE = "fukuemon:console";

/** ヘッダの並び。同じ名前のヘッダを落とさないように、組の配列で運ぶ。 */
export type HeaderList = [string, string][];

/** Service Worker が中継のページに渡し、中継のページがツールのページに渡す HTTP の要求。返事は、添えた MessagePort で受ける。 */
export type PreviewRequest = {
  type: "preview:request";
  method: string;
  /** 接頭辞 `/__uk/<port>` を除いた、`/` で始まるゲストのパスとクエリ。 */
  path: string;
  headers: HeaderList;
  body: ArrayBuffer | null;
  /** 遷移の要求のときに `true` にする。 */
  navigate: boolean;
};

/** ツールのページが MessagePort に返す HTTP の応答。 */
export type PreviewResponse = {
  status: number;
  statusText: string;
  headers: HeaderList;
  body: ArrayBuffer | null;
};

/** Service Worker が、中継のページの識別子と内側の iframe の URL を尋ねるメッセージ。 */
export const WHO_MESSAGE = "relay:who";

/** WHO_MESSAGE の返事。`clientIds` は、CLAIM_MESSAGE で受けた Service Worker のクライアントの ID である。 */
export type RelayIdentity = { relayId: string; href: string; clientIds: string[] };

/** Service Worker が、中継のページに渡すと決めたクライアントの ID を知らせるメッセージ。 */
export const CLAIM_MESSAGE = "relay:claim";

/** CLAIM_MESSAGE の形。 */
export type RelayClaim = { type: typeof CLAIM_MESSAGE; clientIds: string[] };

/**
 * 値が、`type` に文字列を持つメッセージかを判定する。
 *
 * @param data postMessage で受けた値
 * @returns `type` の値。形が違うときは undefined
 */
export function messageType(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null || !("type" in data)) return undefined;
  return typeof data.type === "string" ? data.type : undefined;
}

/**
 * パスの先頭の `/__uk/<port>/` を読む。
 *
 * @param pathname URL の pathname
 * @returns ポートと、接頭辞を除いた `/` で始まるパス。接頭辞が無いときは undefined
 */
export function splitScopedPath(pathname: string): { port: number; path: string } | undefined {
  const match = /^\/__uk\/(\d{1,5})(\/.*)$/.exec(pathname);
  const [, digits, path] = match ?? [];
  if (digits === undefined || path === undefined) return undefined;
  const port = toPort(digits);
  return port === undefined ? undefined : { port, path };
}

/**
 * 中継のページのパス `/__relay/<port>` を読む。
 *
 * @param pathname URL の pathname
 * @returns ポート。形が違うときは undefined
 */
export function relayPort(pathname: string): number | undefined {
  const digits = /^\/__relay\/(\d{1,5})$/.exec(pathname)?.[1];
  return digits === undefined ? undefined : toPort(digits);
}

const MAX_PORT = 65_535;

function toPort(digits: string): number | undefined {
  const port = Number(digits);
  return port >= 1 && port <= MAX_PORT ? port : undefined;
}
