import { describe, expect, it } from "vitest";

import { createCookieJar } from "./cookie-jar";

const START = Date.UTC(2026, 0, 1);
const PAIR_LIMIT = 4096;

function setup() {
  let now = START;
  const jar = createCookieJar({
    hosts: ["localhost", "127.0.0.1", "preview.example"],
    now: () => now,
  });
  return { jar, at: (value: number) => void (now = value) };
}

/** 1 つの Set-Cookie を保管した後の、Cookie の値。 */
const stored = (setCookie: string, path = "/", requestPath = "/") => {
  const { jar } = setup();
  jar.store(path, [setCookie]);
  return jar.headerFor(requestPath);
};

describe("名前と値", () => {
  it.each([
    ["a=1", "a=1"],
    ["a=b=c", "a=b=c"],
    ["a=", "a="],
    ['a="x y"', 'a="x y"'],
    ["\t a \t= 1 \t", "a=1"],
    ["a=\tx\ty", "a=x\ty"],
    ["a", undefined],
    ["=1", undefined],
    ["a=1\x01", undefined],
    ["a=1; Path=/\x7f", undefined],
    ["a=1\n", undefined],
  ])("%j は %j になる", (header, expected) => {
    expect(stored(header)).toBe(expected);
  });

  it("名前と値の合計が上限を超えるものは捨てる", () => {
    const value = "v".repeat(PAIR_LIMIT - 1);
    expect(stored(`a=${value}`)).toBe(`a=${value}`);
    expect(stored(`a=${value}v`)).toBeUndefined();
  });
});

describe("Max-Age と Expires", () => {
  it.each([
    ["a=1; Max-Age=10", "a=1"],
    ["a=1; max-age=99999999999999999999999", "a=1"],
    ["a=1; Max-Age=0", undefined],
    ["a=1; Max-Age=-5", undefined],
    ["a=1; Max-Age=abc", "a=1"],
    ["a=1; Max-Age=-", "a=1"],
    ["a=1; Max-Age=1.5", "a=1"],
    ["a=1; Expires=Thu, 01 Jan 1970 00:00:00 GMT", undefined],
    ["a=1; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=10", "a=1"],
    ["a=1; Expires=nonsense", "a=1"],
    ["a=1; Expires=Mon, 31 Feb 2020 00:00:00 GMT", "a=1"],
    ["a=1; Expires=Wed, 01 Jan 2020 24:00:00 GMT", "a=1"],
    ["a=1; Expires=Wed, 01 Jan 2020 00:60:00 GMT", "a=1"],
    ["a=1; Expires=Wed, 01 Jan 1600 00:00:00 GMT", "a=1"],
  ])("%j は %j になる", (header, expected) => {
    expect(stored(header)).toBe(expected);
  });

  it.each([
    "Sun, 06 Nov 2089 08:49:37 GMT",
    "Sunday, 06-Nov-34 08:49:37 GMT",
    "Sun Nov  6 08:49:37 2089",
  ])("過去でない Expires の形を読む: %s", (date) => {
    expect(stored(`a=1; Expires=${date}`)).toBe("a=1");
  });

  it("時間帯の無い形は UTC で読み、期限の時刻からは送らない", () => {
    const { jar, at } = setup();
    jar.store("/", ["a=1; Expires=Fri Jan  2 00:00:00 2026"]);
    at(Date.UTC(2026, 0, 2) - 1);
    expect(jar.headerFor("/")).toBe("a=1");
    at(Date.UTC(2026, 0, 2));
    expect(jar.headerFor("/")).toBeUndefined();
  });

  it("2 桁の年は、70 以上を 1900 年代にする", () => {
    expect(stored("a=1; Expires=Sun, 06-Nov-94 08:49:37 GMT")).toBeUndefined();
  });

  it("Max-Age の期限の時刻から送らない", () => {
    const { jar, at } = setup();
    jar.store("/", ["a=1; Max-Age=1"]);
    at(START + 999);
    expect(jar.headerFor("/")).toBe("a=1");
    at(START + 1000);
    expect(jar.headerFor("/")).toBeUndefined();
  });
});

describe("Path", () => {
  it.each([
    ["a=1", "/a/b", "/a/c", "a=1"],
    ["a=1", "/a/b", "/", undefined],
    ["a=1", "/login", "/other", "a=1"],
    ["a=1; Path=x", "/a/b", "/a", "a=1"],
    ["a=1; Path=", "/a/b", "/z", undefined],
    ["a=1; Path=/z; Path=x", "/a/b", "/z", undefined],
    ["a=1; Path=/foo", "/", "/foo", "a=1"],
    ["a=1; Path=/foo", "/", "/foo/bar", "a=1"],
    ["a=1; Path=/foo", "/", "/foobar", undefined],
    ["a=1; Path=/foo/", "/", "/foo/bar", "a=1"],
    ["a=1; Path=/foo/", "/", "/foo", undefined],
  ])("%j を %s で受けると、%s への Cookie は %j", (header, path, requestPath, expected) => {
    expect(stored(header, path, requestPath)).toBe(expected);
  });
});

describe("Domain", () => {
  it.each([
    ["localhost", "a=1"],
    [".localhost", "a=1"],
    ["LocalHost", "a=1"],
    ["127.0.0.1", "a=1"],
    ["preview.example", "a=1"],
    ["", "a=1"],
    ["fukuemon.dev", undefined],
    ["example.com", undefined],
    ["sub.localhost", undefined],
  ])("Domain=%s", (domain, expected) => {
    expect(stored(`a=1; Domain=${domain}`)).toBe(expected);
  });
});

describe("保管", () => {
  it("パスの長い順、同じ長さは作った順に送り、上書きは順を変えない", () => {
    const { jar } = setup();
    jar.store("/", ["b=1", "c=1", "b=2; Path=/x", "b=3"]);
    expect(jar.headerFor("/x")).toBe("b=2; b=3; c=1");
  });

  it("同じ応答で、足した Cookie と消した Cookie を反映する", () => {
    const { jar } = setup();
    jar.store("/login", ["state=abc; Secure; HttpOnly; SameSite=Lax; Path=/; Other"]);
    jar.store("/callback", ["session=s; Path=/", "state=; Max-Age=0; Path=/"]);
    expect(jar.headerFor("/")).toBe("session=s");
  });

  it("50 件を超えると、作った順の古いものから捨てる", () => {
    const { jar } = setup();
    jar.store(
      "/",
      Array.from({ length: 51 }, (_, index) => `c${index}=1`),
    );
    const names = jar.headerFor("/")?.split("; ");
    expect(names).toHaveLength(50);
    expect(names?.[0]).toBe("c1=1");
  });

  it("期限切れを先に捨てる", () => {
    const { jar, at } = setup();
    jar.store("/", ["keep=1", "old=1; Max-Age=1"]);
    at(START + 2000);
    jar.store(
      "/",
      Array.from({ length: 49 }, (_, index) => `c${index}=1`),
    );
    expect(jar.headerFor("/")).toContain("keep=1");
  });

  it("clear の後は送らない", () => {
    const { jar } = setup();
    jar.store("/", ["a=1"]);
    jar.clear();
    expect(jar.headerFor("/")).toBeUndefined();
  });

  it("時刻を渡さないときは、今の時刻を使う", () => {
    const jar = createCookieJar({ hosts: [] });
    jar.store("/", ["a=1; Max-Age=60"]);
    expect(jar.headerFor("/")).toBe("a=1");
  });
});
