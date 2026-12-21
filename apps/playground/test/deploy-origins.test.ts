import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deployOrigins } from "../deploy-origins";
import { PROD_SITE_ORIGIN, applySiteOrigin, resolveSiteOrigin } from "../src/shared/lib/origin";

const DEV = "https://dev.fukuemon.dev";

function readPublic(name: string): string {
  return readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
}

describe("resolveSiteOrigin", () => {
  it("未指定と空文字のとき、本番の origin にする", () => {
    expect(resolveSiteOrigin(undefined, true)).toBe(PROD_SITE_ORIGIN);
    expect(resolveSiteOrigin("", true)).toBe(PROD_SITE_ORIGIN);
  });

  it("替えてよいとき、環境変数の値を採る", () => {
    expect(resolveSiteOrigin(DEV, true)).toBe(DEV);
  });

  it("替えてはいけないとき、環境変数があっても本番の origin にする", () => {
    expect(resolveSiteOrigin(DEV, false)).toBe(PROD_SITE_ORIGIN);
  });

  it("替えてよいとき、http://localhost:4321 を受け入れる", () => {
    expect(resolveSiteOrigin("http://localhost:4321", true)).toBe("http://localhost:4321");
  });

  it.each([
    "https://dev.fukuemon.dev/",
    "https://dev.fukuemon.dev/a",
    "https://dev.fukuemon.dev\nX-Test: 1",
    "not-a-url",
    "javascript:alert(1)",
  ])("不正な origin %j は替えてよいときに拒否し、替えてはいけないときに無視する", (invalid) => {
    expect(() => resolveSiteOrigin(invalid, true)).toThrow();
    expect(resolveSiteOrigin(invalid, false)).toBe(PROD_SITE_ORIGIN);
  });
});

describe("applySiteOrigin", () => {
  it("dev の origin のとき、_headers の frame-ancestors と _redirects の遷移先から本番の origin を無くす", () => {
    const headers = applySiteOrigin(readPublic("_headers"), DEV);
    expect(headers).toContain(`frame-ancestors 'self' ${DEV}\n`);
    expect(headers).not.toContain(`${PROD_SITE_ORIGIN}\n`);
    expect(applySiteOrigin(readPublic("_redirects"), DEV)).toContain(`/ ${DEV}/playground 302`);
  });

  it("本番の origin のとき、そのまま返す", () => {
    const headers = readPublic("_headers");
    expect(applySiteOrigin(headers, PROD_SITE_ORIGIN)).toBe(headers);
  });
});

describe("deployOrigins", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "deploy-origins-"));
    mkdirSync(join(root, "dist"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const run = (origin: string) => {
    const plugin = deployOrigins(origin);
    plugin.configResolved({ root, build: { outDir: "dist" } });
    plugin.closeBundle();
  };
  const seed = () => {
    for (const name of ["_headers", "_redirects"]) {
      writeFileSync(join(root, "dist", name), readPublic(name));
    }
  };

  it("build のときだけ適用される", () => {
    expect(deployOrigins(DEV).apply).toBe("build");
  });

  it("dev のビルドでは、出力の 2 つのファイルを dev の origin にする", () => {
    seed();
    run(DEV);
    const out = (name: string) => readFileSync(join(root, "dist", name), "utf8");
    expect(out("_headers")).toContain(`frame-ancestors 'self' ${DEV}`);
    expect(out("_redirects")).toBe(`/ ${DEV}/playground 302\n`);
  });

  it("本番のビルドでは、出力を変えない", () => {
    seed();
    run(PROD_SITE_ORIGIN);
    expect(readFileSync(join(root, "dist", "_redirects"), "utf8")).toBe(readPublic("_redirects"));
  });

  it("出力のファイルが無いとき、失敗する", () => {
    expect(() => run(DEV)).toThrow();
  });

  it("dev のビルドで置き換える対象が無いとき、失敗する", () => {
    writeFileSync(join(root, "dist", "_headers"), "/*\n  X-A: b\n");
    writeFileSync(join(root, "dist", "_redirects"), "");
    expect(() => run(DEV)).toThrow();
  });
});
