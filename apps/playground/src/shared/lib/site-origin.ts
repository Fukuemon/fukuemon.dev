/**
 * プロジェクトの JSON と一覧を置く fukuemon.dev の origin。
 * 開発サーバーでだけ、環境変数 `VITE_SITE_ORIGIN` で替えられる。本番のビルドで読むと、手元の値が配信に入りうる
 */
export const SITE_ORIGIN: string =
  (import.meta.env.DEV ? import.meta.env.VITE_SITE_ORIGIN : undefined) || "https://fukuemon.dev";
