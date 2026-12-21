import type { R2BucketLike, R2ObjectMeta, R2ObjectResult } from "../src/r2";

type StoredObject = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly httpEtag: string;
  readonly uploaded: Date;
};

/** R2 のバケットを模したメモリ上の実装。`get` と `head` の呼び出しを記録する。 */
export class FakeBucket implements R2BucketLike {
  readonly objects = new Map<string, StoredObject>();
  readonly getCalls: {
    key: string;
    range?: { offset: number; length: number };
    etagMatches?: string;
  }[] = [];
  readonly headCalls: string[] = [];
  /** 設定すると、`get` が返す ETag をこの値に替える。入れ替わりの再現に使う。 */
  getEtagOverride: string | undefined;
  /** `true` にすると、`get` が本文の無い結果を返す。 */
  getWithoutBody = false;
  /** 設定すると、`get` の直前に呼ぶ。`head` の後にオブジェクトが入れ替わる場面の再現に使う。 */
  beforeGet: (() => void) | undefined;
  /** `true` にすると、`head` の後に `get` が null を返す。 */
  getMissing = false;

  put(key: string, bytes: Uint8Array<ArrayBuffer>, httpEtag: string, uploaded: Date): void {
    this.objects.set(key, { bytes, httpEtag, uploaded });
  }

  head(key: string): Promise<R2ObjectMeta | null> {
    this.headCalls.push(key);
    const stored = this.objects.get(key);
    return Promise.resolve(stored ? meta(stored) : null);
  }

  get(
    key: string,
    options?: { range?: { offset: number; length: number }; onlyIf?: { etagMatches: string } },
  ): Promise<R2ObjectResult | null> {
    this.getCalls.push({
      key,
      ...(options?.range ? { range: options.range } : {}),
      ...(options?.onlyIf ? { etagMatches: options.onlyIf.etagMatches } : {}),
    });
    this.beforeGet?.();
    const stored = this.objects.get(key);
    if (!stored || this.getMissing) return Promise.resolve(null);
    const base = { ...meta(stored), httpEtag: this.getEtagOverride ?? stored.httpEtag };
    const etagMatches = options?.onlyIf?.etagMatches;
    if (
      this.getWithoutBody ||
      (etagMatches !== undefined &&
        stored.httpEtag.replace(/^W\//, "").replaceAll('"', "") !== etagMatches)
    ) {
      return Promise.resolve(base);
    }
    const range = options?.range;
    const slice = range
      ? stored.bytes.slice(range.offset, range.offset + range.length)
      : stored.bytes;
    return Promise.resolve({ ...base, body: new Blob([slice]).stream() });
  }
}

function meta(stored: StoredObject): R2ObjectMeta {
  return { size: stored.bytes.length, httpEtag: stored.httpEtag, uploaded: stored.uploaded };
}
