import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { assert, afterAll, describe, expect, it } from "vitest";

import { HTTP_PREFIX } from "./record-lines";

const PRELOAD = fileURLToPath(new URL("./guest/http-trace.cjs", import.meta.url));

type Line = Record<string, unknown>;

const isLine = (value: unknown): value is Line => typeof value === "object" && value !== null;

/** value がオブジェクトでなければ、テストを失敗にする。 */
const line = (value: unknown): Line => {
  assert(isLine(value));
  return value;
};

const dirs: string[] = [];
afterAll(async () => {
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

/**
 * preload を読み込んだ Node で script を動かし、標準出力の記録の行と、ほかの行を分けて返す。
 * before を渡すと、preload より先に読み込む。記録の行の時刻は、比べられるように消す。
 */
async function run(script: string, before?: string): Promise<{ records: Line[]; text: string[] }> {
  const dir = await mkdtemp(join(tmpdir(), "http-trace-"));
  dirs.push(dir);
  const file = join(dir, "main.cjs");
  await writeFile(file, script);
  const requires = [`--require ${PRELOAD}`];
  if (before !== undefined) {
    await writeFile(join(dir, "before.cjs"), before);
    requires.unshift(`--require ${join(dir, "before.cjs")}`);
  }
  const { stdout } = await promisify(execFile)(process.execPath, [file], {
    env: { ...process.env, NODE_OPTIONS: requires.join(" ") },
    timeout: 10_000,
  });
  const lines = stdout.split("\n").filter(Boolean);
  return {
    records: lines
      .filter((l) => l.startsWith(HTTP_PREFIX))
      .map((l) => {
        const {
          startedAt: _,
          durationMs: __,
          ...rest
        } = line(JSON.parse(l.slice(HTTP_PREFIX.length)));
        return rest;
      }),
    text: lines.filter((l) => !l.startsWith(HTTP_PREFIX)),
  };
}

const exchanges = (records: Line[]) => records.filter((r) => r["type"] === "exchange");

const responseBody = (records: Line[]) => {
  const response = exchanges(records)[0]?.["response"];
  return isLine(response) ? response["body"] : undefined;
};

const headersOf = (value: unknown): Line[] => {
  const { headers } = line(value);
  assert(Array.isArray(headers));
  return headers.map(line);
};

/** 1 つのサーバーを 3000 番で待ち受け、handler で応答し、client を流してから閉じる script。 */
const oneServer = (handler: string, client: string) => String.raw`
const http = require("node:http");
const server = http.createServer(${handler});
server.listen(3000, "127.0.0.1", async () => {
  const base = "http://127.0.0.1:3000";
  ${client}
  server.close();
});
`;

// 認可サーバー（3001 番）とクライアント（3000 番）を 1 つのプロセスで待ち受け、クライアントが認可サーバーへ fetch する
const TWO_SERVERS = String.raw`
const http = require("node:http");
const listen = (server, port) => new Promise((r) => server.listen(port, "127.0.0.1", r));
(async () => {
  const auth = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => (body += c));
    req.on("end", () => res.end("got " + body));
  });
  await listen(auth, 3001);
  const client = http.createServer(async (req, res) => {
    const r = await fetch("http://localhost:3001/token", { method: "POST", body: "code=x" });
    res.end(await r.text());
  });
  await listen(client, 3000);
  console.log(await (await fetch("http://127.0.0.1:3000/callback")).text());
  auth.close();
  client.close();
})();
`;

/**
 * 3000 番と 3001 番を待ち受け、client（`a` は 3000 番の URL）の fetch の応答を出す script。
 * 3000 番は、/cross を 3001 番へ、/same を同じ origin へ 302 で、/keep を 307 で移し、/loop は自分へ移し続ける。
 * 移った先は echo の値を返す。既定の echo は、メソッド、URL、送信元のヘッダ、本文である。
 */
const REDIRECTS = (
  client: string,
  echo = `req.method + " " + req.url + " from=" + (req.headers["x-playground-from"] ?? "none") + (body ? " " + body : "")`,
  statusOnly = false,
) => String.raw`
const http = require("node:http");
const listen = (server, port) => new Promise((r) => server.listen(port, "127.0.0.1", r));
const reply = (req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => res.end(${echo}));
};
const moves = { "/cross": [302, "http://127.0.0.1:3001/land"], "/cross307": [307, "http://127.0.0.1:3001/land"], "/chain": [302, "/cross"], "/same": [302, "/here"], "/keep": [307, "/here"], "/see": [303, "/here"], "/loop": [302, "/loop"], "/data": [302, "data:text/plain,x"], "/bad": [302, "http://[bad"] };
const countdown = (url) => { const k = Number(url.split("/")[2]); return k > 0 ? [302, "/n/" + (k - 1)] : undefined; };
(async () => {
  const a = http.createServer((req, res) => {
    const move = moves[req.url] ?? (req.url.startsWith("/n/") ? countdown(req.url) : undefined);
    if (!move) return reply(req, res);
    req.resume();
    res.writeHead(move[0], { location: move[1] });
    res.end();
  });
  await listen(a, 3000);
  const b = http.createServer(reply);
  await listen(b, 3001);
  const r = await (async (a) => ${client})("http://127.0.0.1:3000");
  console.log(${statusOnly ? "String(r.status)" : `(await r.text()) + " " + r.redirected`});
  a.close();
  b.close();
})();
`;

const LOGIN = oneServer(
  String.raw`(req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.writeHead(302, { location: "/next", "set-cookie": ["state=a; HttpOnly", "other=b"] });
      res.end("moved");
    });
  }`,
  String.raw`await fetch(base + "/login", { method: "POST", body: "a=1", redirect: "manual", headers: { "x-playground-from": "mine", accept: "text/plain" } });`,
);

describe("http-trace", () => {
  it("待ち受けたポートを、待ち受けた順に 1 行ずつ記録する", async () => {
    const { records } = await run(TWO_SERVERS);
    expect(records.filter((r) => r["type"] === "listen")).toStrictEqual([
      { type: "listen", port: 3001 },
      { type: "listen", port: 3000 },
    ]);
  });

  it("リクエストを処理している間の fetch は、そのリクエストを受けたサーバーのポートを送信元にする", async () => {
    const { records } = await run(TWO_SERVERS);
    expect(exchanges(records).map((r) => [r["url"], r["from"], r["to"]])).toStrictEqual([
      ["/token", "3000", 3001],
      ["/callback", "3001", 3000],
    ]);
  });

  it("訪問者の処理が受け取る本文を、渡したまま受け取れる", async () => {
    const { text } = await run(TWO_SERVERS);
    expect(text).toStrictEqual(["got code=x"]);
  });

  it("リクエストの、送信元のヘッダの値、メソッド、URL、本文を記録する", async () => {
    const { records } = await run(LOGIN);
    const { request, response: _, ...rest } = exchanges(records)[0] ?? {};
    expect({ ...rest, body: line(request)["body"] }).toStrictEqual({
      type: "exchange",
      from: "mine",
      to: 3000,
      method: "POST",
      url: "/login",
      body: { text: "a=1", size: 3, truncated: false },
    });
  });

  it("訪問者が付けた送信元のヘッダを、書き換えずに送る", async () => {
    const { records } = await run(LOGIN);
    const headers = headersOf(exchanges(records)[0]?.["request"]);
    expect(
      headers.filter((h) => ["accept", "x-playground-from"].includes(String(h["name"]))),
    ).toStrictEqual([
      { name: "x-playground-from", value: "mine" },
      { name: "accept", value: "text/plain" },
    ]);
  });

  it("レスポンスのステータスコードと、writeHead に渡したヘッダと、本文を記録する", async () => {
    const { records } = await run(LOGIN);
    const response = line(exchanges(records)[0]?.["response"]);
    expect({
      ...response,
      headers: headersOf(response).filter((h) => h["name"] !== "Date"),
    }).toStrictEqual({
      status: 302,
      headers: [
        { name: "location", value: "/next" },
        { name: "set-cookie", value: "state=a; HttpOnly" },
        { name: "set-cookie", value: "other=b" },
        { name: "Connection", value: "keep-alive" },
        { name: "Keep-Alive", value: "timeout=5" },
        { name: "Transfer-Encoding", value: "chunked" },
      ],
      body: { text: "moved", size: 5, truncated: false },
    });
  });

  it("待ち受けていないプロセスの fetch は、プロセスの ID を送信元にする", async () => {
    const { records } = await run(
      oneServer(
        `(req, res) => res.end("ok")`,
        // 子のプロセスは、NODE_OPTIONS を受け継ぎ、preload を読む
        String.raw`await new Promise((r) => require("node:child_process").execFile(process.execPath, ["-e", "fetch('http://localhost:3000/')"], r));`,
      ),
    );
    expect(String(exchanges(records)[0]?.["from"])).toMatch(/^pid-\d+$/);
  });

  it("外のホストへの fetch には、送信元を示すヘッダを足さない", async () => {
    const { text } = await run(
      `fetch("https://example.invalid/", { headers: { a: "1" } }).then(() => {});`,
      // preload が包む前の fetch を差し替え、届いた引数を出す
      `globalThis.fetch = async (input, init) => { console.log(JSON.stringify([input, init])); return new Response(""); };`,
    );
    expect(text).toStrictEqual(['["https://example.invalid/",{"headers":{"a":"1"}}]']);
  });

  it("ヘッダを組めない fetch は、元の fetch に任せ、Promise の失敗で返す", async () => {
    const { text } = await run(
      `fetch("http://localhost:1/", { headers: { "bad name": "x" } }).catch((e) => console.log(e.name));`,
    );
    expect(text).toStrictEqual(["TypeError"]);
  });

  it("res.write で送った本文も記録する", async () => {
    const { records } = await run(
      oneServer(
        `(req, res) => { res.write("ab"); res.end(Buffer.from("cd")); }`,
        `await (await fetch(base)).text();`,
      ),
    );
    expect(responseBody(records)).toStrictEqual({ text: "abcd", size: 4, truncated: false });
  });

  it("本文は 64 KB で切り、途中で切れた文字は捨てる", async () => {
    const { records } = await run(
      oneServer(`(req, res) => res.end("あ".repeat(30000))`, `await (await fetch(base)).text();`),
    );
    expect(responseBody(records)).toStrictEqual({
      text: "あ".repeat(Math.floor((64 * 1024) / 3)),
      size: 90000,
      truncated: true,
    });
  });

  it("上限まで写した後に届いた本文も、大きさに数える", async () => {
    const { records } = await run(
      oneServer(
        `(req, res) => { res.write("a".repeat(70000)); res.end("あ"); }`,
        `await (await fetch(base)).text();`,
      ),
    );
    expect(responseBody(records)).toStrictEqual({
      text: "a".repeat(64 * 1024),
      size: 70003,
      truncated: true,
    });
  });

  it("NUL を含む本文は、テキストとして記録しない", async () => {
    const { records } = await run(
      oneServer(
        `(req, res) => res.end(Buffer.from([0, 1, 2]))`,
        `await (await fetch(base)).arrayBuffer();`,
      ),
    );
    expect(responseBody(records)).toStrictEqual({ text: null, size: 3, truncated: false });
  });

  it("訪問者の処理が待ってから本文を読んでも、訪問者は本文を受け取れる", async () => {
    const { text } = await run(
      oneServer(
        String.raw`async (req, res) => {
          await new Promise((r) => setTimeout(r, 50));
          let body = "";
          for await (const c of req) body += c;
          res.end("got " + body);
        }`,
        `console.log(await (await fetch(base, { method: "POST", body: "late" })).text());`,
      ),
    );
    expect(text).toStrictEqual(["got late"]);
  });

  it("レスポンスを返す前に切れた通信は、response を null にする", async () => {
    const { records } = await run(
      oneServer(`(req, res) => req.socket.destroy()`, `await fetch(base).catch(() => {});`),
    );
    expect(exchanges(records)[0]?.["response"]).toBeNull();
  });

  it("応答の直後にサーバーを閉じても、受けたポートを記録する", async () => {
    const { records } = await run(String.raw`
const http = require("node:http");
const server = http.createServer((req, res) => { res.end("ok"); server.close(); });
server.listen(3000, "127.0.0.1", () => fetch("http://127.0.0.1:3000/").then((r) => r.text()));
`);
    expect(exchanges(records).map((r) => r["to"])).toStrictEqual([3000]);
  });

  it("同じリクエストで request を出し直しても、1 回だけ記録する", async () => {
    const { records } = await run(
      oneServer(
        `function (req, res) { if (!req.again) { req.again = true; this.emit("request", req, res); return; } res.end("ok"); }`,
        `await (await fetch(base)).text();`,
      ),
    );
    expect(exchanges(records)).toHaveLength(1);
  });

  describe("リダイレクト", () => {
    it("origin が変わるリダイレクトの先には、送信元を示すヘッダを送らない", async () => {
      const { text } = await run(REDIRECTS(`await fetch(a + "/cross")`));
      expect(text).toStrictEqual(["GET /land from=none true"]);
    });

    it("origin が変わるリダイレクトの先には、Cookie と Authorization も送らない", async () => {
      const { text } = await run(
        REDIRECTS(
          `await fetch(a + "/cross", { headers: { cookie: "s=1", authorization: "Bearer x" } })`,
          `req.headers.cookie + " " + req.headers.authorization`,
        ),
      );
      expect(text).toStrictEqual(["undefined undefined true"]);
    });

    it("origin が変わるリダイレクトの先は、ブラウザからの通信として記録する", async () => {
      const { records } = await run(REDIRECTS(`await fetch(a + "/cross")`));
      expect(exchanges(records).map((r) => [r["url"], r["from"]])).toStrictEqual([
        ["/cross", "3000"],
        ["/land", null],
      ]);
    });

    it("同じ origin のリダイレクトの先には、送信元を示すヘッダを送る", async () => {
      const { text } = await run(REDIRECTS(`await fetch(a + "/same")`));
      expect(text).toStrictEqual(["GET /here from=3000 true"]);
    });

    it("307 のリダイレクトは、メソッドと本文を変えずに送り直す", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/keep", { method: "POST", body: "a=1" })`),
      );
      expect(text).toStrictEqual(["POST /here from=3000 a=1 true"]);
    });

    it("302 のリダイレクトは、POST を本文の無い GET にして送り直す", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/same", { method: "POST", body: "a=1" })`),
      );
      expect(text).toStrictEqual(["GET /here from=3000 true"]);
    });

    it("redirect が manual の fetch は、リダイレクトを追わずに返す", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/cross", { redirect: "manual" })`, `"unused"`, true),
      );
      expect(text).toStrictEqual(["302"]);
    });

    it("リダイレクトが 20 回を超えたら、Promise の失敗で返す", async () => {
      const { text } = await run(
        REDIRECTS(
          `await fetch(a + "/loop").catch((e) => ({ text: async () => e.cause.message, redirected: "" }))`,
        ),
      );
      expect(text).toStrictEqual(["redirect count exceeded "]);
    });

    it.each([
      [
        "http と https のほかへのリダイレクト",
        `a + "/data"`,
        "URL scheme must be a HTTP(S) scheme",
      ],
      ["解釈できない Location", `a + "/bad"`, "invalid location"],
      [
        "ストリームの本文の 307 のリダイレクト",
        `a + "/keep", { method: "POST", body: new Blob(["a=1"]).stream(), duplex: "half" }`,
        "cannot replay a stream body",
      ],
    ])("%sは、Promise の失敗で返す", async (_, args, cause) => {
      const { text } = await run(
        REDIRECTS(
          `await fetch(${args}).catch((e) => ({ text: async () => e.message + ": " + e.cause.message, redirected: "" }))`,
        ),
      );
      expect(text).toStrictEqual([`fetch failed: ${cause} `]);
    });

    it("ちょうど 20 回のリダイレクトは、最後の応答を返す", async () => {
      const { text } = await run(REDIRECTS(`await fetch(a + "/n/20")`));
      expect(text).toStrictEqual(["GET /n/0 from=3000 true"]);
    });

    it("同じ origin のリダイレクトの後に origin が変わると、そこで送信元を示すヘッダを外す", async () => {
      const { text } = await run(REDIRECTS(`await fetch(a + "/chain")`));
      expect(text).toStrictEqual(["GET /land from=none true"]);
    });

    it("origin が変わる 307 のリダイレクトは、本文と長さを送り、Cookie を外す", async () => {
      const { text } = await run(
        REDIRECTS(
          `await fetch(a + "/cross307", { method: "PUT", body: "a=1", headers: { cookie: "s=1" } })`,
          `req.method + " " + body + " " + req.headers["content-length"] + " " + req.headers.cookie`,
        ),
      );
      expect(text).toStrictEqual(["PUT a=1 3 undefined true"]);
    });

    it("303 のリダイレクトは、PUT を本文の無い GET にする", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/see", { method: "PUT", body: "a=1" })`),
      );
      expect(text).toStrictEqual(["GET /here from=3000 true"]);
    });

    it("302 のリダイレクトは、POST でないメソッドと本文を変えない", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/same", { method: "PUT", body: "a=1" })`),
      );
      expect(text).toStrictEqual(["PUT /here from=3000 a=1 true"]);
    });

    it("応答の url は、最後に移った先の URL にする", async () => {
      const { text } = await run(
        REDIRECTS(
          `await fetch(a + "/chain").then((r) => ({ text: async () => r.url, redirected: r.redirected }))`,
        ),
      );
      expect(text).toStrictEqual(["http://127.0.0.1:3001/land true"]);
    });

    it("訪問者が付けた送信元のヘッダは、Node の fetch と同じく origin が変わる先にも送る", async () => {
      const { text } = await run(
        REDIRECTS(`await fetch(a + "/cross", { headers: { "x-playground-from": "mine" } })`),
      );
      expect(text).toStrictEqual(["GET /land from=mine true"]);
    });
  });
});
