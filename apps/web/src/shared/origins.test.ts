import { describe, expect, it } from "vitest";
import { applyOrigins, PROD_PLAYGROUND_ORIGIN, PROD_SITE_ORIGIN, resolveOrigins } from "./origins";

const DEV = { site: "https://dev.fukuemon.dev", playground: "https://dev-play.fukuemon.dev" };

describe("resolveOrigins", () => {
  it("環境変数が無いとき、本番の origin にする", () => {
    expect(resolveOrigins({})).toStrictEqual({
      site: PROD_SITE_ORIGIN,
      playground: PROD_PLAYGROUND_ORIGIN,
    });
  });

  it("空文字は未指定として扱う", () => {
    expect(resolveOrigins({ PUBLIC_SITE_ORIGIN: "", PUBLIC_PLAYGROUND_ORIGIN: "" })).toStrictEqual({
      site: PROD_SITE_ORIGIN,
      playground: PROD_PLAYGROUND_ORIGIN,
    });
  });

  it("環境変数の値を採る", () => {
    expect(
      resolveOrigins({
        PUBLIC_SITE_ORIGIN: DEV.site,
        PUBLIC_PLAYGROUND_ORIGIN: DEV.playground,
      }),
    ).toStrictEqual(DEV);
  });

  it("http://localhost:4321 を受け入れる", () => {
    expect(
      resolveOrigins({
        PUBLIC_SITE_ORIGIN: "http://localhost:4321",
        PUBLIC_PLAYGROUND_ORIGIN: "http://localhost:4321",
      }),
    ).toStrictEqual({
      site: "http://localhost:4321",
      playground: "http://localhost:4321",
    });
  });

  it.each([
    "https://dev.fukuemon.dev/",
    "https://dev.fukuemon.dev/a",
    "https://dev.fukuemon.dev\nX-Test: 1",
    " https://dev.fukuemon.dev",
    "not-a-url",
    "javascript:alert(1)",
  ])("不正な origin %j を拒否する", (invalid) => {
    expect(() => resolveOrigins({ PUBLIC_SITE_ORIGIN: invalid })).toThrow();
    expect(() => resolveOrigins({ PUBLIC_PLAYGROUND_ORIGIN: invalid })).toThrow();
  });
});

describe("applyOrigins", () => {
  const text = `a ${PROD_SITE_ORIGIN} b ${PROD_PLAYGROUND_ORIGIN} c ${PROD_SITE_ORIGIN}`;

  it("本番の origin のとき、そのまま返す", () => {
    expect(applyOrigins(text, { site: PROD_SITE_ORIGIN, playground: PROD_PLAYGROUND_ORIGIN })).toBe(
      text,
    );
  });

  it("dev の origin のとき、2 つの origin を全て置き換え、本番の値を残さない", () => {
    expect(applyOrigins(text, DEV)).toBe(`a ${DEV.site} b ${DEV.playground} c ${DEV.site}`);
  });
});
