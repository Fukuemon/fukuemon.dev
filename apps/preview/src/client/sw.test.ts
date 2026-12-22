import { describe, expect, it } from "vitest";

import { messageType, type PreviewRequest, type RelayClaim } from "../protocol";
import { createPreviewFetch, injectShim, type FetchInput, type PreviewClient } from "./sw";

const ORIGIN = "https://preview.example.test";

type Reply = (request: PreviewRequest) => unknown;

const ok: Reply = () => ({ status: 200, statusText: "OK", headers: [], body: null });

/** 中継のページの代わり。識別子を答え、要求を記録して reply の値を返す。 */
function relay(port: number, relayId: string, { href = "", reply = ok } = {}) {
  const requests: PreviewRequest[] = [];
  const claimed: string[] = [];
  const client: PreviewClient = {
    id: `relay-${relayId}`,
    url: `${ORIGIN}/__relay/${port}?r=${relayId}`,
    postMessage: (message, transfer) => {
      if (isClaim(message)) {
        claimed.push(...message.clientIds);
        return;
      }
      const [replyPort] = transfer;
      if (!(replyPort instanceof MessagePort)) throw new Error("MessagePort が無い");
      if (isRequest(message)) {
        requests.push(message);
        const answer = reply(message);
        if (answer !== undefined) replyPort.postMessage(answer);
      } else {
        replyPort.postMessage({ relayId, href, clientIds: claimed });
      }
    },
  };
  return { client, requests, claimed };
}

const isRequest = (message: unknown): message is PreviewRequest =>
  typeof message === "object" && message !== null && "method" in message;

const isClaim = (message: unknown): message is RelayClaim => messageType(message) === "relay:claim";

function setup(windows: PreviewClient[], clients: Record<string, string> = {}) {
  return createPreviewFetch({
    origin: ORIGIN,
    frameAncestors: "'self' https://play.example.test",
    listWindows: async () => windows,
    findClient: async (id) => {
      const url = clients[id];
      return url === undefined ? undefined : { id, url, postMessage: () => undefined };
    },
    identifyTimeoutMs: 50,
    responseTimeoutMs: 50,
  });
}

type InputOptions = {
  clientId?: string;
  resultingClientId?: string;
  referrer?: string;
  method?: string;
  mode?: RequestMode;
  destination?: RequestDestination;
};

function input(
  url: string,
  { clientId = "", resultingClientId = "", referrer = "", ...request }: InputOptions = {},
): FetchInput {
  return {
    clientId,
    resultingClientId,
    request: {
      url: url.startsWith("/") ? `${ORIGIN}${url}` : url,
      method: request.method ?? "GET",
      mode: request.mode ?? "no-cors",
      destination: request.destination ?? (request.mode === "navigate" ? "iframe" : ""),
      referrer,
      headers: new Headers({ accept: "*/*" }),
      arrayBuffer: async () => new TextEncoder().encode("body").buffer,
    },
  };
}

const send = async (handle: ReturnType<typeof setup>, request: FetchInput) => {
  const response = handle(request);
  if (response === undefined) throw new Error("中継しなかった");
  return response;
};

describe("中継する要求", () => {
  it.each(["https://cdn.example.test/a.js", `${ORIGIN}/__uk/sw.js`, `${ORIGIN}/__uk/ws-shim.js`])(
    "%s はネットワークに任せる",
    (url) => {
      expect(setup([])(input(url))).toBeUndefined();
    },
  );

  it("接頭辞を除いたパスとクエリ、ヘッダ、本文を渡し、COEP と CORP を付けて返す", async () => {
    const target = relay(5173, "a");
    const response = await send(
      setup([target.client]),
      input("/__uk/5173/src/main.tsx?t=123", { method: "POST" }),
    );
    expect(target.requests[0]).toMatchObject({
      method: "POST",
      path: "/src/main.tsx?t=123",
      headers: [["accept", "*/*"]],
    });
    expect(new TextDecoder().decode(target.requests[0]?.body ?? undefined)).toBe("body");
    expect(response.headers.get("Cross-Origin-Embedder-Policy")).toBe("require-corp");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
  });

  it.each([
    ["navigate", true],
    ["cors", false],
  ] as const)("mode が %s の要求は、navigate を %s にする", async (mode, navigate) => {
    const target = relay(5173, "a");
    await send(setup([target.client]), input("/__uk/5173/", { mode }));
    expect(target.requests[0]?.navigate).toBe(navigate);
  });

  it("URL の番号のポートの中継のページに渡す", async () => {
    const first = relay(5173, "a");
    const second = relay(5174, "b");
    const handle = setup([first.client, second.client]);
    await send(handle, input("/__uk/5174/"));
    expect([first.requests.length, second.requests.length]).toStrictEqual([0, 1]);
  });

  it("絶対パスの資源は、要求したクライアントの URL からポートを決める", async () => {
    const first = relay(5173, "a");
    const second = relay(5174, "b");
    const handle = setup([first.client, second.client], { page: `${ORIGIN}/__uk/5174/` });
    await send(handle, input("/@vite/client", { clientId: "page" }));
    expect(second.requests[0]?.path).toBe("/@vite/client");
  });

  it("遷移で覚えたクライアントは、URL がスコープの外に変わっても同じ中継のページに渡す", async () => {
    const first = relay(5173, "a");
    const second = relay(5173, "b");
    const handle = setup([first.client, second.client], { next: `${ORIGIN}/pushed` });
    await send(
      handle,
      input("/__uk/5173/", {
        mode: "navigate",
        resultingClientId: "next",
        referrer: `${ORIGIN}/__relay/5173?r=a`,
      }),
    );
    await send(handle, input("/api", { clientId: "next" }));
    expect([first.requests.length, second.requests.length]).toStrictEqual([2, 0]);
  });

  it("中継のページが 1 つのときは、識別子を尋ねずに渡す", async () => {
    const target = relay(5173, "a");
    const asked: unknown[] = [];
    const client: PreviewClient = {
      id: target.client.id,
      url: target.client.url,
      postMessage: (message, transfer) => {
        asked.push(message);
        target.client.postMessage(message, transfer);
      },
    };
    await send(setup([client]), input("/__uk/5173/"));
    expect(asked.map(messageType)).toStrictEqual(["preview:request"]);
    expect(target.requests).toHaveLength(1);
  });

  const navigation = (resultingClientId: string, referrer: string) =>
    input("/__uk/5173/", { mode: "navigate", resultingClientId, referrer });

  it("1 つのときに開いたページの資源は、同じ URL の中継のページが増えても最初のページに渡す", async () => {
    const page = `${ORIGIN}/__uk/5173/`;
    const first = relay(5173, "a", { href: page });
    const second = relay(5173, "b", { href: page });
    const windows = [first.client];
    const handle = setup(windows, { doc: page });
    await send(handle, navigation("doc", `${ORIGIN}/__relay/5173?r=a`));
    windows.push(second.client);
    await send(handle, input("/api", { clientId: "doc", referrer: page }));
    expect([first.requests.length, second.requests.length]).toStrictEqual([2, 0]);
  });

  it("ページの中の遷移は、遷移元のクライアントの中継のページを引き継ぐ", async () => {
    const first = relay(5173, "a");
    const second = relay(5173, "b");
    const windows = [first.client];
    const handle = setup(windows);
    await send(handle, navigation("one", ""));
    windows.push(second.client);
    await send(
      handle,
      input("/__uk/5173/next", { mode: "navigate", clientId: "one", resultingClientId: "two" }),
    );
    await send(handle, input("/api", { clientId: "two" }));
    expect([first.requests.length, second.requests.length]).toStrictEqual([3, 0]);
  });

  it("覚えた中継のページが無くなったら、別のページに渡さず 504 にする", async () => {
    const first = relay(5173, "a");
    const second = relay(5173, "b");
    const windows = [first.client];
    const handle = setup(windows);
    await send(handle, navigation("doc", ""));
    windows.splice(0, 1, second.client);
    expect((await send(handle, input("/api", { clientId: "doc" }))).status).toBe(504);
    expect(second.requests).toHaveLength(0);
  });

  it("?r= の中継のページの返事が遅いときは、待ってからそのページに渡す", async () => {
    const slow = relay(5173, "a");
    const other = relay(5173, "b");
    const late: PreviewClient = {
      ...slow.client,
      postMessage: (message, transfer) => {
        setTimeout(() => slow.client.postMessage(message, transfer), 30);
      },
    };
    const handle = createPreviewFetch({
      origin: ORIGIN,
      frameAncestors: "'self'",
      listWindows: async () => [late, other.client],
      findClient: async () => undefined,
      identifyTimeoutMs: 1,
      responseTimeoutMs: 200,
    });
    await send(handle, navigation("doc", `${ORIGIN}/__relay/5173?r=a`));
    expect([slow.requests.length, other.requests.length]).toStrictEqual([1, 0]);
  });

  it("?r= の中継のページが答えないときは、別のページに渡さず 504 にする", async () => {
    const other = relay(5173, "b");
    const silent: PreviewClient = {
      id: "silent",
      url: `${ORIGIN}/__relay/5173?r=a`,
      postMessage: () => undefined,
    };
    const handle = setup([silent, other.client]);
    const response = await send(handle, navigation("doc", `${ORIGIN}/__relay/5173?r=a`));
    expect(response.status).toBe(504);
    expect(other.requests).toHaveLength(0);
  });

  it("内側の iframe の URL は、ハッシュを除いて Referer と比べる", async () => {
    const first = relay(5173, "a", { href: `${ORIGIN}/pushed?q=1#h` });
    const second = relay(5173, "b", { href: `${ORIGIN}/__uk/5173/` });
    const handle = setup([first.client, second.client]);
    await send(handle, navigation("doc", `${ORIGIN}/pushed?q=1`));
    expect([first.requests.length, second.requests.length]).toStrictEqual([1, 0]);
  });

  it("別のポートの資源を読んでも、ページのポートを変えない", async () => {
    const first = relay(5173, "a");
    const second = relay(5174, "b");
    const handle = setup([first.client, second.client], { page: `${ORIGIN}/__uk/5173/` });
    await send(handle, input("/a", { clientId: "page" }));
    await send(handle, input("/__uk/5174/logo.png", { clientId: "page" }));
    await send(handle, input("/b", { clientId: "page" }));
    expect(first.requests.map(({ path }) => path)).toStrictEqual(["/a", "/b"]);
  });

  it("同じポートの 2 タブは、Referer の ?r=、内側の URL の順に見分け、同じ URL では後勝ちにする", async () => {
    const page = `${ORIGIN}/__uk/5173/`;
    const first = relay(5173, "a", { href: `${page}one` });
    const second = relay(5173, "b", { href: `${page}two` });
    const third = relay(5173, "c", { href: `${page}two` });
    const handle = setup([first.client, second.client, third.client]);
    const navigate = (referrer: string) =>
      send(handle, input("/__uk/5173/x", { mode: "navigate", referrer }));
    await navigate(`${ORIGIN}/__relay/5173?r=b`);
    await navigate(`${page}one`);
    await navigate(`${page}two`);
    await navigate("");
    expect([first, second, third].map((each) => each.requests.length)).toStrictEqual([1, 1, 2]);
  });
});

describe("Service Worker が止まって経路を忘れた後", () => {
  const page = `${ORIGIN}/__uk/5173/`;

  /** 同じ URL を表示する 2 つの中継のページ。後のページが、URL の一致では選ばれる。 */
  async function restarted(pageUrl = page) {
    const first = relay(5173, "a", { href: page });
    const second = relay(5173, "b", { href: page });
    const other = relay(5174, "c");
    const windows = [first.client, second.client, other.client];
    const clients = { doc: pageUrl, worker: page };
    const before = setup(windows, clients);
    const referrer = `${ORIGIN}/__relay/5173?r=a`;
    await send(
      before,
      input("/__uk/5173/", { mode: "navigate", resultingClientId: "doc", referrer }),
    );
    await send(before, input("/__uk/5173/w.js", { clientId: "worker", referrer }));
    first.requests.length = 0;
    return { first, second, other, handle: setup(windows, clients) };
  }

  it.each(["doc", "worker"])(
    "%s の要求は、ID を覚えた中継のページに届き、次からは尋ねない",
    async (clientId) => {
      const { first, second, handle } = await restarted();
      await send(handle, input("/api", { clientId, referrer: page }));
      await send(handle, input("/api", { clientId, referrer: page }));
      expect([first.requests.length, second.requests.length]).toStrictEqual([2, 0]);
    },
  );

  it("URL がスコープの外に変わったページも、ポートと中継のページを戻す", async () => {
    const { first, handle } = await restarted(`${ORIGIN}/pushed`);
    await send(handle, input("/api", { clientId: "doc", referrer: `${ORIGIN}/pushed` }));
    expect(first.requests).toHaveLength(1);
  });

  it("別のポートの資源を読んでも、そのポートの中継のページには ID を知らせない", async () => {
    const { first, other, handle } = await restarted();
    await send(handle, input("/__uk/5174/logo.png", { clientId: "doc" }));
    await send(handle, input("/api", { clientId: "doc" }));
    expect(other.claimed).toStrictEqual([]);
    expect(first.requests).toHaveLength(1);
  });

  it("URL がスコープの外に変わったページが別のポートの資源を読んでも、ページのポートを変えない", async () => {
    const { first, other, handle } = await restarted(`${ORIGIN}/pushed`);
    await send(handle, input("/__uk/5174/logo.png", { clientId: "doc" }));
    await send(handle, input("/api", { clientId: "doc", referrer: `${ORIGIN}/pushed` }));
    expect(other.claimed).toStrictEqual([]);
    expect(first.requests).toHaveLength(1);
  });

  /** `relay:who` を受けた中継のページの ID を記録する。 */
  function tracked(asked: string[], { client }: ReturnType<typeof relay>): PreviewClient {
    return {
      ...client,
      postMessage: (message, transfer) => {
        if (messageType(message) === "relay:who") asked.push(client.id);
        client.postMessage(message, transfer);
      },
    };
  }

  it.each([
    [
      "/__uk/5173/api",
      [
        [5173, "a"],
        [5174, "b"],
      ],
      [],
    ],
    [
      "/__uk/5175/api",
      [
        [5173, "a"],
        [5174, "b"],
      ],
      [],
    ],
    [
      "/__uk/5173/api",
      [
        [5173, "a"],
        [5173, "b"],
        [5174, "c"],
      ],
      // 所有の確認と、内側の URL の確認で 2 回ずつ尋ねる
      ["relay-a", "relay-b", "relay-a", "relay-b"],
    ],
    [
      "/api",
      [
        [5173, "a"],
        [5174, "b"],
      ],
      ["relay-a", "relay-b"],
    ],
  ] as const)(
    "%s の要求で中継のページが %j のとき、%j に尋ねる",
    async (path, relays, expected) => {
      const asked: string[] = [];
      const windows = relays.map(([port, id]) => tracked(asked, relay(port, id)));
      const handle = setup(windows, { doc: page });
      await send(handle, input(path, { clientId: "doc", referrer: page }));
      expect(asked).toStrictEqual(expected);
    },
  );

  it("経路の無いページが別のポートの資源を読んでも、そのポートに結び付けない", async () => {
    const other = relay(5174, "c");
    const handle = setup([other.client], { doc: page });
    await send(handle, input("/__uk/5174/logo.png", { clientId: "doc" }));
    expect(other.claimed).toStrictEqual([]);
  });

  it("中継のページの返事が遅くても、待ってからそのページに渡す", async () => {
    const first = relay(5173, "a", { href: page });
    const second = relay(5173, "b", { href: page });
    first.claimed.push("doc");
    const late: PreviewClient = {
      ...first.client,
      postMessage: (message, transfer) => {
        setTimeout(() => first.client.postMessage(message, transfer), 30);
      },
    };
    const handle = createPreviewFetch({
      origin: ORIGIN,
      frameAncestors: "'self'",
      listWindows: async () => [late, second.client],
      findClient: async () => undefined,
      identifyTimeoutMs: 1,
      responseTimeoutMs: 200,
    });
    await send(handle, input("/__uk/5173/api", { clientId: "doc", referrer: page }));
    expect([first.requests.length, second.requests.length]).toStrictEqual([1, 0]);
  });
});

describe("中継できないとき", () => {
  it("ポートが分からないときは 404 にする", async () => {
    expect((await send(setup([]), input("/a"))).status).toBe(404);
    expect((await send(setup([]), input("/a", { referrer: "x" }))).status).toBe(404);
  });

  it("中継のページが無いか識別子を答えないときは 504 にする", async () => {
    const silent: PreviewClient = {
      id: "silent",
      url: `${ORIGIN}/__relay/5173`,
      postMessage: () => undefined,
    };
    expect((await send(setup([]), input("/__uk/5173/"))).status).toBe(504);
    expect((await send(setup([silent]), input("/__uk/5173/"))).status).toBe(504);
  });

  it("返事が無いときは 504 にする", async () => {
    const target = relay(5173, "a", { reply: () => undefined });
    expect((await send(setup([target.client]), input("/__uk/5173/"))).status).toBe(504);
  });

  it.each([
    { error: "失敗" },
    "text",
    { status: 200 },
    { status: 99, statusText: "", headers: [], body: null },
    { status: 200.5, statusText: "", headers: [], body: null },
    { status: 200, statusText: 1, headers: [], body: null },
    { status: 200, statusText: "", headers: [["a"]], body: null },
    { status: 200, statusText: "", headers: [], body: "text" },
    { type: "x", status: 200, statusText: "", headers: [], body: null },
  ])("返事が %j のときは 502 にする", async (answer) => {
    const target = relay(5173, "a", { reply: () => answer });
    expect((await send(setup([target.client]), input("/__uk/5173/"))).status).toBe(502);
  });
});

describe("埋め込みと直接の表示", () => {
  it.each(["document", "frame", "object"] as const)(
    "destination が %s の遷移は、中継せず 403 にする",
    async (destination) => {
      const target = relay(5173, "a");
      const response = await send(
        setup([target.client]),
        input("/__uk/5173/", { mode: "navigate", destination, method: "POST" }),
      );
      expect(response.status).toBe(403);
      expect(target.requests).toHaveLength(0);
      expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors");
    },
  );

  it("frame-ancestors は、ゲストの CSP を残して足し、エラーの応答にも付ける", async () => {
    const target = relay(5173, "a", {
      reply: () => ({
        status: 200,
        statusText: "",
        headers: [["Content-Security-Policy", "default-src 'self'"]],
        body: null,
      }),
    });
    const response = await send(setup([target.client]), input("/__uk/5173/"));
    expect(response.headers.get("Content-Security-Policy")).toBe(
      "default-src 'self', frame-ancestors 'self' https://play.example.test",
    );
    const missing = await send(setup([]), input("/__uk/5173/"));
    expect(missing.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://play.example.test",
    );
  });
});

describe("応答の本文", () => {
  const html = (status: number, type: string) =>
    relay(5173, "a", {
      reply: () => ({
        status,
        statusText: "",
        headers: [
          ["Content-Type", type],
          ["Content-Length", "13"],
          ["ETag", '"x"'],
        ],
        body: new TextEncoder().encode("<head></head>").buffer,
      }),
    });

  it("HTML には WebSocket のスクリプトを足し、長さと ETag を外す", async () => {
    const handle = setup([html(200, "text/html; charset=utf-8").client]);
    const response = await send(handle, input("/__uk/5173/", { mode: "navigate" }));
    expect(await response.text()).toBe('<head><script src="/__uk/ws-shim.js"></script></head>');
    expect(response.headers.has("Content-Length")).toBe(false);
    expect(response.headers.has("ETag")).toBe(false);
  });

  it.each(["text/plain", "text/html; charset=Shift_JIS"])("%s の本文は変えない", async (type) => {
    const handle = setup([html(200, type).client]);
    const response = await send(handle, input("/__uk/5173/", { mode: "navigate" }));
    expect(await response.text()).toBe("<head></head>");
  });

  it.each(["text/html", 'Text/HTML; Charset="UTF-8"', "text/html;charset=utf8"])(
    "%s の遷移には足す",
    async (type) => {
      const handle = setup([html(200, type).client]);
      const response = await send(handle, input("/__uk/5173/", { mode: "navigate" }));
      expect(await response.text()).toContain("ws-shim.js");
    },
  );

  it("fetch で読む HTML は変えない", async () => {
    const handle = setup([html(200, "text/html").client]);
    const response = await send(handle, input("/__uk/5173/frag", { mode: "cors" }));
    expect(await response.text()).toBe("<head></head>");
  });

  it("本文を持てない状態では本文を捨てる", async () => {
    const handle = setup([html(304, "text/html").client]);
    const response = await send(handle, input("/__uk/5173/"));
    expect([response.status, response.body]).toStrictEqual([304, null]);
  });

  it.each([
    ['<!doctype html><html><head lang="a"><x>', '<!doctype html><html><head lang="a">|<x>'],
    ["<!DOCTYPE html><p>", "<!DOCTYPE html>|<p>"],
    ["<header></header>", "|<header></header>"],
    ["<!-- <head> --><head><x>", "<!-- <head> --><head>|<x>"],
    ["<!-- <head> --><!doctype html><p>", "<!-- <head> --><!doctype html>|<p>"],
    ["<p><!-- <head>", "|<p><!-- <head>"],
  ])("%s のスクリプトの位置", (source, expected) => {
    expect(injectShim(source)).toBe(
      expected.replace("|", '<script src="/__uk/ws-shim.js"></script>'),
    );
  });
});
