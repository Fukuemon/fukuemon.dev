import type { R2Bucket, R2Object, R2ObjectBody } from "@cloudflare/workers-types";
import type { R2BucketLike, R2ObjectMeta } from "../src/r2";

// constraint: workers-types の ReadableStream は DOM の ReadableStream と型が合わないので、`body` は照合の対象に含めない。残りの操作と結果を `typecheck` で確かめる
declare const real: R2Bucket;

/** `head` の戻り値が、Worker の読むメタデータを満たす。 */
export async function headMeta(key: string): Promise<R2ObjectMeta | null> {
  return await real.head(key);
}

/** `get` が、Worker の渡す引数を受け取り、メタデータだけの結果と本文つきの結果を返す。 */
export async function getMeta(
  key: string,
  options: Parameters<R2BucketLike["get"]>[1],
): Promise<R2ObjectMeta | null> {
  const object: R2Object | R2ObjectBody | null = await real.get(key, options);
  return object;
}
