import { describe, expect, it } from "vitest";

import { scopeLocation } from "./preview-location";

/** UTF-8 のバイトを、1 バイト 1 文字にした文字列。ヘッダの値の読み方と同じである。 */
const asLatin1 = (text: string) =>
  Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("");

describe("Location の書き換え", () => {
  it.each([
    ["/", "/__uk/3000/"],
    ["/x?q=1#h", "/__uk/3000/x?q=1#h"],
    ["/../4000/x", "/__uk/3000/4000/x"],
    ["/%2e%2e/4000/x", "/__uk/3000/4000/x"],
    ["/../../x", "/__uk/3000/x"],
    ["/\\evil.example/x", "/__uk/3000//evil.example/x"],
    ["/\t/evil.example", "/__uk/3000//evil.example"],
    ["/__uk/4000/x", "/__uk/4000/x"],
    ["/__uk/1/x", "/__uk/1/x"],
    ["/__uk/65535/x", "/__uk/65535/x"],
    ["/__uk/0/x", "/__uk/3000/__uk/0/x"],
    ["/__uk/65536/x", "/__uk/3000/__uk/65536/x"],
    ["/__uk/4000", "/__uk/3000/__uk/4000"],
    ["/__relay/3000", "/__uk/3000/__relay/3000"],
    [asLatin1("/日本"), "/__uk/3000/%E6%97%A5%E6%9C%AC"],
  ])("%j は %j にする", (location, expected) => {
    expect(scopeLocation(location, 3000)).toBe(expected);
  });

  it.each([
    "//host/x",
    "https://example.com/x",
    "http://localhost:3000/x",
    "http://127.0.0.1:3000/x",
    "authorize",
    "../c",
    "?a=1",
    "",
  ])("%j は変えない", (location) => {
    expect(scopeLocation(location, 3000)).toBe(location);
  });
});
