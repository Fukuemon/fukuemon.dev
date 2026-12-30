/**
 * 配信元が教材の起点 JSON を返すかの確認。check-unkernel-manifests.mts と article-gate.mts が共有する。
 */

import { nmIdLockPart, sha256Hex } from "./unkernel-images.mts";

const HTTP_OK = 200;
const TIMEOUT_MS = 30_000;

/**
 * `<origin>/images/node/<教材の ID>.json` を取り、失敗の理由を返す。成功なら undefined。
 * `lock` に package-lock.json の中身を渡すと、配信元のイメージの ID がその lock から作ったものかも確認する。
 */
export async function manifestProblem(
  origin: string,
  materialId: string,
  request: typeof fetch = fetch,
  lock?: Uint8Array,
): Promise<string | undefined> {
  const url = new URL(`/images/node/${materialId}.json`, origin);
  try {
    const response = await request(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status !== HTTP_OK) return `HTTP ${response.status}`;
    const body: unknown = await response.json();
    const actual =
      typeof body === "object" && body !== null && "materialId" in body
        ? body.materialId
        : undefined;
    if (actual !== materialId) return `materialId が違う: ${String(actual)}`;
    return lock === undefined ? undefined : lockMismatch(body, lock);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** 起点 JSON の `nmId` が、`lock` から決まる前半で始まらなければ、その理由を返す。 */
function lockMismatch(body: unknown, lock: Uint8Array): string | undefined {
  const nmId =
    typeof body === "object" && body !== null && "nmId" in body ? String(body.nmId) : undefined;
  const expected = nmIdLockPart(sha256Hex(lock));
  return nmId?.startsWith(`${expected}-`)
    ? undefined
    : `package-lock.json から決まる ID（${expected}）と、イメージの ID（${String(nmId)}）が違う`;
}
