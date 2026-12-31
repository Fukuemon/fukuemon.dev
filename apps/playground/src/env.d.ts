/** 読む環境変数。宣言すると、ドットで読めて、Vite がビルドで値だけに置き換える */
interface ImportMetaEnv {
  readonly VITE_SITE_ORIGIN?: string;
  readonly VITE_DEPLOY_TARGET?: string;
  readonly VITE_RUNTIME_IMAGES_ORIGIN?: string;
  readonly VITE_PREVIEW_ORIGIN?: string;
}
