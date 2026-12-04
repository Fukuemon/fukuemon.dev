import { describe, expect, it } from "vitest";

import { formatPreviewUrl, initialPath, parsePreviewInput, toAssignedUrl } from "./preview-url";

const ASSIGNED = "https://abc-5173.webcontainer-api.io/";

describe("parsePreviewInput", () => {
  it.each([
    ["localhost:5173/a", { port: 5173, path: "/a" }],
    ["http://localhost:5173/a?q=1#top", { port: 5173, path: "/a?q=1#top" }],
    ["localhost:5173", { port: 5173, path: "/" }],
    ["  localhost:3000/b  ", { port: 3000, path: "/b" }],
    ["localhost:5173?q=1", { port: 5173, path: "/?q=1" }],
    ["localhost:80/", { port: 80, path: "/" }],
  ])("%s を受ける", (input, expected) => {
    expect(parsePreviewInput(input)).toStrictEqual(expected);
  });

  it.each([
    "",
    "javascript:alert(1)",
    "https://localhost:5173/",
    "127.0.0.1:5173",
    "localhost/a",
    "localhost:0/",
    "localhost:65536/",
    "localhost:5173@evil.example/",
    "http://user@localhost:5173/",
    "evil.example:5173/",
  ])("%s は受けない", (input) => {
    expect(parsePreviewInput(input)).toBeUndefined();
  });

  it.each(["localhost:3000//evil.example/", "localhost:3000/\\evil.example"])(
    "%s は、割り当ての URL の origin の中のパスになる",
    (input) => {
      const target = parsePreviewInput(input);
      expect(target?.port).toBe(3000);
      const resolved = toAssignedUrl(ASSIGNED, target?.path ?? "");
      expect(new URL(resolved ?? "").origin).toBe(new URL(ASSIGNED).origin);
    },
  );

  it.each([
    { port: 5173, path: "/a?q=1#top" },
    { port: 80, path: "/" },
  ])("欄に出す文字列を入れ直すと、同じ開く先に戻る（$port）", (target) => {
    expect(parsePreviewInput(formatPreviewUrl(target))).toStrictEqual(target);
  });
});

describe("toAssignedUrl", () => {
  it("割り当ての URL の origin にパスを付ける", () => {
    expect(toAssignedUrl(ASSIGNED, "/a?q=1#top")).toBe(
      "https://abc-5173.webcontainer-api.io/a?q=1#top",
    );
  });
});

describe("initialPath と formatPreviewUrl", () => {
  it("割り当ての URL を、localhost とポートの形で出す", () => {
    expect(formatPreviewUrl({ port: 5173, path: initialPath(ASSIGNED) })).toBe("localhost:5173/");
  });
});
