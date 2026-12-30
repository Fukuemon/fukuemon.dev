/**
 * 配信元が教材の起点 JSON を返すかの確認。check-unkernel-manifests.mts と article-gate.mts が共有する。
 */

const HTTP_OK = 200;
const TIMEOUT_MS = 30_000;

/** `<origin>/images/node/<教材の ID>.json` を取り、失敗の理由を返す。成功なら undefined。 */
export async function manifestProblem(
  origin: string,
  materialId: string,
  request: typeof fetch = fetch,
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
    return actual === materialId ? undefined : `materialId が違う: ${String(actual)}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
