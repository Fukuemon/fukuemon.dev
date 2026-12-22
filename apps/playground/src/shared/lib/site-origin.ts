import { resolveSiteOrigin } from "./origin";

/**
 * プロジェクトの JSON と一覧を置く fukuemon.dev の origin。
 * 環境変数 `VITE_SITE_ORIGIN` で替えられるのは、開発サーバーと、`VITE_DEPLOY_TARGET=dev` のビルドだけにする。本番のビルドでは固定する
 */
export const SITE_ORIGIN: string = resolveSiteOrigin(
  import.meta.env["VITE_SITE_ORIGIN"],
  import.meta.env.DEV || import.meta.env["VITE_DEPLOY_TARGET"] === "dev",
);
