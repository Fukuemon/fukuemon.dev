import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

import worker from "../index";
import { handleRequest, type Env } from "./handler";
import { RETURN_SCRIPT } from "./return-page";

const ORIGIN = "https://preview.example.test";

const assets = vi.fn<Env["ASSETS"]["fetch"]>(async () => new Response("script"));
const env: Env = {
  ASSETS: { fetch: assets },
  TOOL_ORIGIN: "https://play.example.test",
  SITE_ORIGIN: "https://site.example.test",
};

const get = (path: string, headers: Record<string, string> = {}) =>
  handleRequest(new Request(`${ORIGIN}${path}`, { headers }), env);

describe("中継のページ", () => {
  it("COEP、CORP、frame-ancestors、Referrer-Policy を返し、ツールの origin を埋める", async () => {
    const response = await get("/__relay/5173");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cross-Origin-Embedder-Policy")).toBe("require-corp");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors https://play.example.test https://site.example.test",
    );
    expect(response.headers.get("Referrer-Policy")).toBe("same-origin");
    const html = await response.text();
    expect(html).toContain('data-tool-origin="https://play.example.test"');
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html.indexOf("<iframe")).toBeLessThan(html.indexOf('<script src="/__relay.js">'));
  });

  it.each(["/__relay/0", "/__relay/65536", "/__relay/a", "/__relay/5173/x"])(
    "%s は 404 にする",
    async (path) => {
      expect((await get(path, { Referer: `${ORIGIN}/__uk/5173/` })).status).toBe(404);
    },
  );
});

describe("スクリプト", () => {
  it.each([
    ["/__relay.js", "/relay.js"],
    ["/__uk/sw.js", "/sw.js"],
    ["/__uk/ws-shim.js", "/ws-shim.js"],
  ])("%s は、アセットの %s を返す", async (path, file) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/javascript");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(assets.mock.lastCall?.[0].url).toBe(`${ORIGIN}${file}`);
  });

  it("アセットが無いときは 404 にする", async () => {
    assets.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect((await get("/__relay.js")).status).toBe(404);
  });
});

describe("スコープの外の遷移", () => {
  it("Referer のポートの下へ、クエリを残して 307 で戻す", async () => {
    const response = await get("/page2.html?a=1", { Referer: `${ORIGIN}/__uk/5174/index.html` });
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/__uk/5174/page2.html?a=1");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
  });

  it.each([
    ["/a", undefined],
    ["/a", "not a url"],
    ["/a", "https://other.example.test/__uk/5173/"],
    ["/__uk/5173/a", `${ORIGIN}/__uk/5173/`],
  ])("%s（Referer %s）は戻さず 404 にする", async (path, referer) => {
    const response = await get(path, referer === undefined ? {} : { Referer: referer });
    expect(response.status).toBe(404);
  });
});

describe("中継のページを Referer にした遷移", () => {
  it("リダイレクト先を、中継のページのポートの下へ 307 で戻す", async () => {
    const response = await get("/login?next=a", { Referer: `${ORIGIN}/__relay/5173?r=a` });
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/__uk/5173/login?next=a");
  });
});

describe("Referer でポートが決まらない iframe の遷移", () => {
  const frame = { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe" };

  it("親を読んで戻る HTML を、404 と埋め込みのヘッダで返す", async () => {
    const response = await get("/pushed", { ...frame, Referer: `${ORIGIN}/pushed` });
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cross-Origin-Embedder-Policy")).toBe("require-corp");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://play.example.test https://site.example.test",
    );
    expect(await response.text()).toContain(RETURN_SCRIPT);
  });

  it.each([
    ["/__uk/5173/a", frame],
    ["/__relay/a", frame],
    ["/a", { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" }],
    ["/a", { "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "iframe" }],
  ])("%s（%j）には HTML を返さない", async (path, headers) => {
    const response = await get(path, headers);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  /** 親の pathname を差し替えてスクリプトを実行し、置き換え先の URL を返す。 */
  function run(parentPath: string | undefined, pathname = "/pushed") {
    const replace = vi.fn<(url: string) => void>();
    const parent = {
      get location() {
        if (parentPath === undefined) throw new Error("別の origin");
        return { pathname: parentPath };
      },
    };
    runInNewContext(RETURN_SCRIPT, {
      window: { parent },
      location: { pathname, search: "?a=1", hash: "#b", replace },
    });
    return replace.mock.calls.map(([url]) => url);
  }

  it("親の中継のページのポートの下へ、クエリとハッシュを残して置き換える", () => {
    expect(run("/__relay/5173")).toStrictEqual(["/__uk/5173/pushed?a=1#b"]);
    expect(run("/__relay/5173", "//evil.example.test/")).toStrictEqual([
      "/__uk/5173//evil.example.test/?a=1#b",
    ]);
  });

  it.each([undefined, "/", "/__relay/0", "/__relay/65536", "/__relay/5173/x", "/__uk/5173/"])(
    "親が %s のときは置き換えない",
    (parentPath) => {
      expect(run(parentPath)).toStrictEqual([]);
    },
  );
});

describe("Service Worker のスクリプト", () => {
  it("先頭で frame-ancestors の値を設定する", async () => {
    assets.mockResolvedValueOnce(new Response("body();"));
    const response = await get("/__uk/sw.js");
    expect(await response.text()).toBe(
      `self.PREVIEW_FRAME_ANCESTORS="'self' https://play.example.test https://site.example.test";\nbody();`,
    );
  });
});

describe("起動の 1 か所", () => {
  it("fetch を handleRequest に渡す", async () => {
    expect((await worker.fetch(new Request(`${ORIGIN}/`), env)).status).toBe(404);
  });
});
