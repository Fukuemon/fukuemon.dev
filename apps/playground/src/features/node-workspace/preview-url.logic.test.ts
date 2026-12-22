import { describe, expect, it } from "vitest";

import {
  formatPreviewUrl,
  initialPath,
  keepOpenPorts,
  parsePreviewInput,
  portKey,
  resolveNavigation,
  toAssignedUrl,
} from "./preview-url.logic";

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

  it("/ で始まらないパスで origin が変わるときは undefined を返す", () => {
    expect(toAssignedUrl(ASSIGNED, ".evil.example/")).toBeUndefined();
  });
});

const RELAYED = "https://preview.example.test/__uk/5173/";

describe("中継のページを使う割り当ての URL", () => {
  it.each([
    ["/", `${RELAYED}`],
    ["/a?q=1#top", `${RELAYED}a?q=1#top`],
    ["/../5173/a", `${RELAYED}../5173/a`],
  ])("%s は、接頭辞の後ろにつなぐ", (path, expected) => {
    expect(toAssignedUrl(RELAYED, path)).toBe(expected);
  });

  it.each(["/../3000/a", "/%2e%2e/3000/a", "a", ".evil.example/"])(
    "%s は接頭辞の外になるので undefined を返す",
    (path) => {
      expect(toAssignedUrl(RELAYED, path)).toBeUndefined();
    },
  );

  it.each([
    [RELAYED, "/"],
    [`${RELAYED}a/b?q=1#top`, "/a/b?q=1#top"],
  ])("%s の欄のパスは、接頭辞を除く", (url, expected) => {
    expect(initialPath(url)).toBe(expected);
  });
});

const PORT_3000 = { port: 3000, url: "https://abc-3000.webcontainer-api.io/" };
const PORT_5173 = { port: 5173, url: ASSIGNED };
const PORTS = [PORT_3000, PORT_5173];

describe("resolveNavigation", () => {
  it("待ち受けているポートなら、そのポートとパスを返す", () => {
    expect(resolveNavigation("localhost:5173/a", PORTS)).toStrictEqual({
      port: PORT_5173,
      path: "/a",
    });
  });

  it.each(["localhost:9999/", "https://example.com/", "あ"])(
    "%s では undefined を返す",
    (input) => {
      expect(resolveNavigation(input, PORTS)).toBeUndefined();
    },
  );
});

describe("keepOpenPorts", () => {
  it("一覧に無いポートの状態を落とし、割り当ての URL が変わったポートの状態も落とす", () => {
    const state = new Map([
      [portKey(PORT_3000), "/a"],
      [portKey(PORT_5173), "/b"],
      [portKey({ port: 8080, url: "https://abc-8080.webcontainer-api.io/" }), "/c"],
    ]);
    const reopened = { port: 3000, url: "https://def-3000.webcontainer-api.io/" };
    expect([...keepOpenPorts(state, [reopened, PORT_5173])]).toStrictEqual([
      [portKey(PORT_5173), "/b"],
    ]);
  });
});

describe("initialPath と formatPreviewUrl", () => {
  it("割り当ての URL を、localhost とポートの形で出す", () => {
    expect(formatPreviewUrl({ port: 5173, path: initialPath(ASSIGNED) })).toBe("localhost:5173/");
  });
});
