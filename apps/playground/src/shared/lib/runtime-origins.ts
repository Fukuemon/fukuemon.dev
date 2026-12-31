import { assertOrigin } from "./origin";

/**
 * イメージを配る origin。`/images` の下を読む。
 * 本番のビルドでは固定し、開発サーバーと `VITE_DEPLOY_TARGET=dev` のビルドだけ、環境変数 `VITE_RUNTIME_IMAGES_ORIGIN` で替えられる
 */
// constraint: 各環境の origin は、Vite が import.meta.env を置き換えた後に到達しない分岐に置く。ほかの環境の値が出力に残ると、deploy-playground.yml の検査が失敗する
export const RUNTIME_IMAGES_ORIGIN: string =
  import.meta.env.DEV || import.meta.env.VITE_DEPLOY_TARGET === "dev"
    ? assertOrigin(
        import.meta.env.VITE_RUNTIME_IMAGES_ORIGIN || "https://dev-runtime-images.fukuemon.dev",
        "VITE_RUNTIME_IMAGES_ORIGIN",
      )
    : "https://runtime-images.fukuemon.dev";

/** プレビューの中継のページと Service Worker を置く origin。替えられる条件は RUNTIME_IMAGES_ORIGIN と同じで、環境変数は `VITE_PREVIEW_ORIGIN` である */
export const PREVIEW_ORIGIN: string =
  import.meta.env.DEV || import.meta.env.VITE_DEPLOY_TARGET === "dev"
    ? assertOrigin(
        import.meta.env.VITE_PREVIEW_ORIGIN || "https://dev-preview.fukuemon.dev",
        "VITE_PREVIEW_ORIGIN",
      )
    : "https://preview.fukuemon.dev";
