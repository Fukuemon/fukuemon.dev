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
