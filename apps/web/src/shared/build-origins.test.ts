import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { headersOrigins, siteOriginCss } from "./build-origins";
import { buildDoneArgs } from "./lib/build-done.logic";
import { present } from "./lib/present.logic";
import { PROD_PLAYGROUND_ORIGIN, PROD_SITE_ORIGIN } from "./origins";

const PROD = { site: PROD_SITE_ORIGIN, playground: PROD_PLAYGROUND_ORIGIN };
const DEV = { site: "https://dev.fukuemon.dev", playground: "https://dev-play.fukuemon.dev" };
const CSS = `[data-prose] a[href^="http"]:not([href^="${PROD_SITE_ORIGIN}"]) {}`;
const HEADERS = `/playground-projects/*\n  Access-Control-Allow-Origin: ${PROD_PLAYGROUND_ORIGIN}\n`;

describe("siteOriginCss", () => {
  it("サイト共通 CSS の外部リンク判定を、このビルドの origin にする", () => {
    expect(siteOriginCss(DEV).transform(CSS, "/app/src/styles/site.css")).toBe(
      CSS.replace(PROD_SITE_ORIGIN, DEV.site),
    );
  });

  it("本番のビルドでは、サイト共通 CSS の値が変わらない", () => {
    expect(siteOriginCss(PROD).transform(CSS, "/app/src/styles/site.css?used")).toBe(CSS);
  });

  it("ほかのファイルは変えない", () => {
    expect(siteOriginCss(DEV).transform(CSS, "/app/src/styles/other.css")).toBeUndefined();
  });
});

describe("headersOrigins", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "headers-origins-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (origins: typeof PROD) => {
    const done = present(headersOrigins(origins).hooks["astro:build:done"]);
    void done(buildDoneArgs(pathToFileURL(`${dir}/`)));
    return readFileSync(join(dir, "_headers"), "utf8");
  };

  it("dev のビルドでは、CORS の許可元を dev のプレイグラウンドにする", () => {
    writeFileSync(join(dir, "_headers"), HEADERS);
    const out = run(DEV);
    expect(out).toContain(`Access-Control-Allow-Origin: ${DEV.playground}`);
    expect(out).not.toContain(PROD_PLAYGROUND_ORIGIN);
  });

  it("本番のビルドでは、_headers を変えない", () => {
    writeFileSync(join(dir, "_headers"), HEADERS);
    expect(run(PROD)).toBe(HEADERS);
  });

  it("dev のビルドで置き換える対象が無いとき、失敗する", () => {
    writeFileSync(join(dir, "_headers"), "/*\n  X-A: b\n");
    expect(() => run(DEV)).toThrow();
  });

  it("_headers が無いとき、失敗する", () => {
    expect(() => run(PROD)).toThrow();
  });
});
