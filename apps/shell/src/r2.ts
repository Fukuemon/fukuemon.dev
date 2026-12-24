/** R2 のオブジェクトのうち、Worker が読むメタデータ。 */
export type R2ObjectMeta = {
  readonly size: number;
  /** 引用符つきの ETag。R2 は強い ETag を返す。 */
  readonly httpEtag: string;
  readonly uploaded: Date;
};

/** `get` の結果。条件に合わないときは、本文の無いメタデータだけが返る。 */
export type R2ObjectResult = R2ObjectMeta & {
  readonly body?: ReadableStream<Uint8Array>;
};

/** Worker が使う R2 のバケットの操作。R2 のバインディングが満たす。 */
export type R2BucketLike = {
  head(key: string): Promise<R2ObjectMeta | null>;
  get(
    key: string,
    options?: {
      readonly range?: { readonly offset: number; readonly length?: number };
      readonly onlyIf?: { readonly etagMatches: string };
    },
  ): Promise<R2ObjectResult | null>;
};

/** Worker の環境。`wrangler.jsonc` の `r2_buckets` と `vars` が渡す。 */
export type Env = {
  readonly IMAGES: R2BucketLike;
  /** `Access-Control-Allow-Origin` に返す play の origin。完全に一致した Origin にだけ返す。 */
  readonly ALLOWED_ORIGIN: string;
};
