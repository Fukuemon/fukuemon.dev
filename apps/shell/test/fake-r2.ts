import type { R2BucketLike, R2ObjectMeta, R2ObjectResult } from "../src/r2";

type StoredObject = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly httpEtag: string;
  readonly uploaded: Date;
};

type GetOptions = {
  range?: { offset: number; length?: number };
  onlyIf?: { etagMatches: string };
};

/** R2 のバケットを模したメモリ上の実装。`get` と `head` の呼び出しを記録する。 */
export type FakeBucket = R2BucketLike & {
  readonly objects: Map<string, StoredObject>;
  readonly getCalls: {
    key: string;
    range?: { offset: number; length?: number };
    etagMatches?: string;
  }[];
  readonly headCalls: string[];
  /** `get` が返したストリームのうち、`cancel()` で閉じられた回数。 */
  canceledBodies: number;
  /** 設定すると、`get` が返す ETag をこの値に替える。入れ替わりの再現に使う。 */
  getEtagOverride: string | undefined;
  /** `true` にすると、`get` が本文の無い結果を返す。 */
  getWithoutBody: boolean;
  /** 設定すると、`get` の直前に呼ぶ。`head` の後にオブジェクトが入れ替わる場面の再現に使う。 */
  beforeGet: (() => void) | undefined;
  /** `true` にすると、`head` の後に `get` が null を返す。 */
  getMissing: boolean;
  /** `true` にすると、範囲外の `get` で例外を投げず空の本文を返す。防御経路の検証に使う。 */
  returnBodyOnOutOfRange: boolean;
  put: (key: string, bytes: Uint8Array<ArrayBuffer>, httpEtag: string, uploaded: Date) => void;
};

/** 空のバケットを作る。 */
export function createFakeBucket(): FakeBucket {
  const bucket: FakeBucket = {
    objects: new Map(),
    getCalls: [],
    headCalls: [],
    canceledBodies: 0,
    getEtagOverride: undefined,
    getWithoutBody: false,
    beforeGet: undefined,
    getMissing: false,
    returnBodyOnOutOfRange: false,
    put(key, bytes, httpEtag, uploaded) {
      bucket.objects.set(key, { bytes, httpEtag, uploaded });
    },
    head(key) {
      bucket.headCalls.push(key);
      const stored = bucket.objects.get(key);
      return Promise.resolve(stored ? meta(stored) : null);
    },
    get(key: string, options?: GetOptions): Promise<R2ObjectResult | null> {
      bucket.getCalls.push({
        key,
        ...(options?.range ? { range: options.range } : {}),
        ...(options?.onlyIf ? { etagMatches: options.onlyIf.etagMatches } : {}),
      });
      try {
        bucket.beforeGet?.();
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
      const stored = bucket.objects.get(key);
      if (!stored || bucket.getMissing) return Promise.resolve(null);
      const base = { ...meta(stored), httpEtag: bucket.getEtagOverride ?? stored.httpEtag };
      const etagMatches = options?.onlyIf?.etagMatches;
      if (
        bucket.getWithoutBody ||
        (etagMatches !== undefined &&
          stored.httpEtag.replace(/^W\//, "").replaceAll('"', "") !== etagMatches)
      ) {
        return Promise.resolve(base);
      }
      const range = options?.range;
      if (
        range !== undefined &&
        range.offset >= stored.bytes.length &&
        !bucket.returnBodyOnOutOfRange
      ) {
        return Promise.reject(new Error("The requested range is not satisfiable (10039)"));
      }
      const slice = range
        ? range.length === undefined
          ? stored.bytes.slice(range.offset)
          : stored.bytes.slice(range.offset, range.offset + range.length)
        : stored.bytes;
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            if (slice.byteLength > 0) controller.enqueue(slice);
            controller.close();
          },
          cancel() {
            bucket.canceledBodies += 1;
          },
        },
        { highWaterMark: 0 },
      );
      return Promise.resolve({ ...base, body });
    },
  };
  return bucket;
}

function meta(stored: StoredObject): R2ObjectMeta {
  return { size: stored.bytes.length, httpEtag: stored.httpEtag, uploaded: stored.uploaded };
}
