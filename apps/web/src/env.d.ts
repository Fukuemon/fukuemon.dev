/** 読む環境変数。宣言すると、ドットで読めて、Vite がビルドで値だけに置き換える */
interface ImportMetaEnv {
  readonly PUBLIC_PLAYGROUND_ORIGIN?: string;
  readonly PUBLIC_GARDEN_SCROLL?: string;
}
