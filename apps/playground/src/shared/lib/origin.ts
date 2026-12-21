/** 本番の fukuemon.dev の origin。`public/_headers` と `public/_redirects` に書いた値でもある */
export const PROD_SITE_ORIGIN = "https://fukuemon.dev";

/**
 * このビルドの fukuemon.dev の origin を決める。
 * 環境変数の値は、`allowed` のときだけ採る。本番のビルドで採ると、手元の値が配信に入りうる
 */
export function resolveSiteOrigin(override: string | undefined, allowed: boolean): string {
  return (allowed ? override : undefined) || PROD_SITE_ORIGIN;
}

/** 本番の origin を、このビルドの origin に置き換える。本番のビルドでは、そのまま返す */
export function applySiteOrigin(text: string, origin: string): string {
  return text.replaceAll(PROD_SITE_ORIGIN, origin);
}
