import type { AstroIntegration, AstroIntegrationLogger } from "astro";

type BuildDoneArgs = Parameters<NonNullable<AstroIntegration["hooks"]["astro:build:done"]>>[0];

/**
 * `astro:build:done` に渡す引数を作る。テストで使う。
 * @param dir ビルドの出力のディレクトリ
 * @param logger 差し替える logger の関数。指定しない関数は何もしない
 * @returns ページと assets が空の引数
 * @example
 * await hook(buildDoneArgs(pathToFileURL(`${dir}/`), { warn: vi.fn() }));
 */
export function buildDoneArgs(
  dir: URL,
  logger: Partial<AstroIntegrationLogger> = {},
): BuildDoneArgs {
  const silent: AstroIntegrationLogger = {
    options: { destination: { write: () => {} }, level: "silent" },
    label: "test",
    fork: () => silent,
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    flush: () => {},
    close: () => {},
    ...logger,
  };
  return { dir, pages: [], assets: new Map(), collections: {}, logger: silent };
}
