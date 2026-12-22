import { resolveOrigins } from "./origins";

/** 記事に埋め込む実行環境のツールを置く origin。ブラウザに配るスクリプトも読むので、node のモジュールと分けて置く。dev のビルドだけ、環境変数 `PUBLIC_PLAYGROUND_ORIGIN` で替える */
export const PLAYGROUND_ORIGIN: string = resolveOrigins({
  PUBLIC_PLAYGROUND_ORIGIN: import.meta.env["PUBLIC_PLAYGROUND_ORIGIN"],
}).playground;
