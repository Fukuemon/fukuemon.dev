/** 本番の fukuemon.dev の origin。`public/_headers` と `public/_redirects` に書いた値でもある */
export const PROD_SITE_ORIGIN = "https://fukuemon.dev";

/** 環境変数の origin 文字列を検証する。末尾のスラッシュ、パス、改行、空白、非 HTTP スキームなどを拒否する */
export function assertOrigin(value: string, name: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} は不正な origin である: ${JSON.stringify(value)}`);
  }
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.origin !== value) {
    throw new Error(`${name} は不正な origin である: ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * このビルドの fukuemon.dev の origin を決める。
 * 環境変数の値は、`allowed` のときだけ採る。本番のビルドで採ると、手元の値が配信に入りうる
 */
export function resolveSiteOrigin(override: string | undefined, allowed: boolean): string {
  const value = allowed ? override : undefined;
  return value ? assertOrigin(value, "VITE_SITE_ORIGIN") : PROD_SITE_ORIGIN;
}

/** 本番の origin を、このビルドの origin に置き換える。本番のビルドでは、そのまま返す */
export function applySiteOrigin(text: string, origin: string): string {
  return text.replaceAll(PROD_SITE_ORIGIN, origin);
}
