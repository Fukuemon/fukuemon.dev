/** 本番の origin。環境変数が無いときの値で、`public/_headers` と `src/styles/site.css` に書いた値でもある */
export const PROD_SITE_ORIGIN = "https://fukuemon.dev";
export const PROD_PLAYGROUND_ORIGIN = "https://play.fukuemon.dev";

export type Origins = { site: string; playground: string };

/** ビルド時の環境変数 `PUBLIC_SITE_ORIGIN` と `PUBLIC_PLAYGROUND_ORIGIN` から、このビルドの origin を決める。未指定と空文字は本番の値にする */
export function resolveOrigins(env: Record<string, string | undefined>): Origins {
  return {
    site: env.PUBLIC_SITE_ORIGIN || PROD_SITE_ORIGIN,
    playground: env.PUBLIC_PLAYGROUND_ORIGIN || PROD_PLAYGROUND_ORIGIN,
  };
}

/** 本番の origin を、このビルドの origin に置き換える。本番のビルドでは、そのまま返す */
export function applyOrigins(text: string, origins: Origins): string {
  return text
    .replaceAll(PROD_PLAYGROUND_ORIGIN, origins.playground)
    .replaceAll(PROD_SITE_ORIGIN, origins.site);
}
