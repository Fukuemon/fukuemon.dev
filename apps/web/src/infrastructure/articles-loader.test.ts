import { matchesGlob } from "node:path/posix";
import { afterEach, describe, expect, it, vi } from "vitest";
import { articlesLoader, seriesLoader } from "./articles-loader";

const patterns = vi.hoisted((): string[][] => []);
vi.mock("astro/loaders", () => ({
  glob: ({ pattern }: { pattern: string[] }) => {
    patterns.push(pattern);
    return { name: "glob", load: () => Promise.resolve() };
  },
}));

const SAMPLE = ["article-elements/index.md", "article-elements/body-and-figure.md"];
const REAL = ["real/index.md", "real/intro.md", "standalone.md"];

/** loader が glob に渡した pattern で読み込むファイルを返す */
function loaded(create: () => unknown): string[] {
  patterns.length = 0;
  create();
  const [pattern = []] = patterns;
  const excluded = pattern.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
  const included = pattern.filter((p) => !p.startsWith("!"));
  return [...SAMPLE, ...REAL].filter(
    (file) =>
      included.some((p) => matchesGlob(file, p)) && !excluded.some((p) => matchesGlob(file, p)),
  );
}

describe("記事とシリーズの読み込み", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("本番向けのビルドでは、サンプル記事とそのシリーズを読み込まず、ほかは読み込む", () => {
    vi.stubEnv("SITE_DEPLOY_TARGET", "prod");

    expect(loaded(articlesLoader)).toEqual(["real/intro.md", "standalone.md"]);
    expect(loaded(seriesLoader)).toEqual(["real/index.md"]);
  });

  it("本番向けの値が無いビルドでは、サンプル記事も読み込む", () => {
    vi.stubEnv("SITE_DEPLOY_TARGET", "");

    expect(loaded(articlesLoader)).toEqual([
      "article-elements/body-and-figure.md",
      "real/intro.md",
      "standalone.md",
    ]);
    expect(loaded(seriesLoader)).toEqual(["article-elements/index.md", "real/index.md"]);
  });

  it("本番向けの値を書き間違えたビルドは失敗する", () => {
    vi.stubEnv("SITE_DEPLOY_TARGET", "production");

    expect(articlesLoader).toThrow("SITE_DEPLOY_TARGET");
  });
});
