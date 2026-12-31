/** サンプル記事を置く、`src/content/articles/` 直下のディレクトリの名前。E2E と画面の確認に使い、本番には出さない。 */
export const SAMPLE_CONTENT_DIRS = ["article-elements"] as const;

/**
 * ビルド時の環境変数 `SITE_DEPLOY_TARGET` が `prod` のときだけ、本番向けのビルドにする。未指定と空文字は本番向けにしない。
 * 本番向けの値は、本番へ配信する手順だけが渡す。
 * @throws {Error} `prod` でも空でもない値のとき
 */
export function isProductionBuild(env: Record<string, string | undefined>): boolean {
  const value = env["SITE_DEPLOY_TARGET"];
  if (!value) return false;
  if (value !== "prod") {
    throw new Error(`SITE_DEPLOY_TARGET は prod か未指定にする: ${JSON.stringify(value)}`);
  }
  return true;
}

/** 記事とシリーズの collection の glob に足す、読み込まないファイルの pattern。 */
export function excludedContentPatterns(env: Record<string, string | undefined>): string[] {
  return isProductionBuild(env) ? SAMPLE_CONTENT_DIRS.map((dir) => `!${dir}/**`) : [];
}
