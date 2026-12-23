import { describe, expect, it, vi } from "vitest";

import { createFakeGuest, type FakeReply, latin1Bytes } from "../test/fake-guest";
import { createFakeVm } from "../test/fake-vm";
import { type GuestRequest, isGuestError, requestGuest } from "./http-client";
import type { Vm } from "./vm";

const request: GuestRequest = {
  method: "GET",
  path: "/a?b=1",
  headers: [],
  body: null,
  cookie: undefined,
};

const ok = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nhi";

function setup(reply: string | FakeReply) {
  const guest = createFakeGuest(() => (typeof reply === "string" ? { chunks: [reply] } : reply));
  const vm = { ...createFakeVm().vm, connect: guest.connect };
  const send = (extra: Partial<GuestRequest> = {}, signal = new AbortController().signal) =>
    requestGuest(vm, 3000, { ...request, ...extra }, signal);
  return { guest, send };
}

const read = async (body: ReadableStream<Uint8Array> | null) =>
  body === null ? null : new Response(body).text();

const failure = async (run: Promise<unknown>) => {
  const error = await run.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return String(error);
};

describe("要求", () => {
  it("Host、Connection: close、identity を送り、受けた禁止ヘッダは捨てる", async () => {
    const { guest, send } = setup(ok);
    await send({
      headers: [
        ["cookie", "stolen=1"],
        ["Cookie", "stolen=2"],
        ["cookie2", "x"],
        ["accept-encoding", "br"],
        ["origin", "https://preview.example"],
        ["referer", "https://preview.example/"],
        ["sec-fetch-mode", "cors"],
        ["proxy-authorization", "x"],
        ["expect", "100-continue"],
        ["x-method-override", "TRACE"],
        ["x-http-method", "PUT"],
        ["x-test", "1"],
      ],
    });
    expect(guest.sent()).toBe(
      "GET /a?b=1 HTTP/1.1\r\nHost: 127.0.0.1:3000\r\nx-http-method: PUT\r\nx-test: 1\r\n" +
        "Accept-Encoding: identity\r\nConnection: close\r\n\r\n",
    );
  });

  it("Cookie は、渡した値の 1 行だけを要求行の直後に足す", async () => {
    const { guest, send } = setup(ok);
    await send({ cookie: "a=1; b=\xe3", headers: [["cookie", "stolen=1"]] });
    expect(guest.sent()).toMatch(/^GET \/a\?b=1 HTTP\/1\.1\r\nCookie: a=1; b=\xe3\r\nHost: /);
    expect(guest.sent().match(/cookie:/gi)).toHaveLength(1);
  });

  it.each([
    [new Uint8Array(0).buffer, "Content-Length: 0\r\n", ""],
    [null, "Content-Length: 0\r\n", ""],
    [latin1Bytes("abc").buffer, "Content-Length: 3\r\n", "abc"],
  ])("POST の本文の長さとバイトを送る: %o", async (body, line, tail) => {
    const { guest, send } = setup(ok);
    await send({ method: "POST", body });
    expect(guest.sent()).toContain(line);
    expect(guest.sent().endsWith(`\r\n\r\n${tail}`)).toBe(true);
  });

  it("64 KiB を超える本文も送る", async () => {
    const { guest, send } = setup(ok);
    const body = new Uint8Array(70_000).fill(97);
    await send({ method: "POST", body: body.buffer, cookie: "a=1" });
    await vi.waitFor(() => expect(guest.sent().endsWith("a".repeat(70_000))).toBe(true));
    expect(guest.sent().match(/Cookie:/g)).toHaveLength(1);
  });

  it.each([
    { path: "/a b" },
    { path: "/a\r\nX: 1" },
    { path: "/a\n" },
    { path: "/a\0" },
    { path: "/日本" },
    { path: "/a#b" },
    { path: "http://example.com/" },
    { method: "GET\r\n" },
    { method: "CONNECT" },
    { method: "trace" },
    { method: "TRACK" },
    { headers: [["x y", "1"]] },
    { headers: [["x", "1\r\nSet-Cookie: a=1"]] },
    { headers: [["x", "1\n"]] },
    { headers: [["x", "\0"]] },
    { cookie: "a=1\r\nX: 1" },
  ] satisfies Partial<GuestRequest>[])("拒む要求は、接続しない: %o", async (extra) => {
    const { guest, send } = setup(ok);
    const error = await send(extra).catch((reason: unknown) => reason);
    expect(isGuestError(error)).toBe(true);
    expect(guest.connections).toHaveLength(0);
  });

  it("接続できないときは、固定の文にする", async () => {
    const connect: Vm["connect"] = async () => {
      throw new Error("ECONNREFUSED 127.0.0.1");
    };
    const vm = { ...createFakeVm().vm, connect };
    expect(await failure(requestGuest(vm, 1, request, new AbortController().signal))).toBe(
      "Error: ゲストのポートに接続できない",
    );
  });
});

describe("応答", () => {
  const head =
    "HTTP/1.1 201 Created\r\nSet-Cookie: a=1; Expires=Wed, 09 Jun 2100 10:18:14 GMT\r\n" +
    "Set-Cookie: b=2; HttpOnly\r\nSet-Cookie2: c=3\r\nX-A: 1\r\nConnection: close\r\n" +
    "Content-Length: 2\r\n\r\nhi";

  it.each([
    ["まとめて", [head]],
    ["1 バイトずつ", head.split("")],
    ["LF だけの行の終わりで", [head.replaceAll("\r\n", "\n")]],
    ["空行を前に置いて", [`\r\n${head}`]],
  ])("%s 届いても、Set-Cookie を順に取り出し、ヘッダから除く", async (_, chunks) => {
    const response = await setup({ chunks }).send();
    expect(response).toMatchObject({
      status: 201,
      statusText: "Created",
      setCookies: ["a=1; Expires=Wed, 09 Jun 2100 10:18:14 GMT", "b=2; HttpOnly"],
    });
    expect(response.headers).toStrictEqual([
      ["content-length", "2"],
      ["x-a", "1"],
    ]);
    expect(await read(response.body)).toBe("hi");
  });

  it("1xx の頭の Set-Cookie は取り出さない", async () => {
    const response = await setup(
      `HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 103 Early Hints\r\nSet-Cookie: x=1\r\n\r\n${head}`,
    ).send();
    expect(response.setCookies).toHaveLength(2);
    expect(response.status).toBe(201);
  });

  const chunked = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n";

  it("chunked は、拡張とトレーラを読み捨てる", async () => {
    const response = await setup(
      `${chunked}A;x=1\r\n0123456789\r\n1\r\na\r\n0\r\nSet-Cookie: t=1\r\n\r\n`,
    ).send();
    expect(await read(response.body)).toBe("0123456789a");
    expect(response.setCookies).toStrictEqual([]);
  });

  it.each([
    ["サイズが空", "\r\n"],
    ["16 進でない", "zz\r\n"],
    ["塊の後の CRLF が無い", "1\r\nabc\r\n0\r\n\r\n"],
    ["終わりの塊の前の切断", "1\r\na\r\n"],
    ["長すぎる行", `1;${"x".repeat(5000)}\r\n`],
  ])("chunked の誤りは、本文の失敗にする: %s", async (_, rest) => {
    const response = await setup(`${chunked}${rest}`).send();
    await expect(read(response.body)).rejects.toThrow();
  });

  it.each(["gzip, chunked", "gzip", "chunked\r\nTransfer-Encoding: chunked"])(
    "chunked だけでない Transfer-Encoding は失敗にする: %s",
    async (coding) => {
      const run = setup(`HTTP/1.1 200 OK\r\nTransfer-Encoding: ${coding}\r\n\r\n0\r\n\r\n`).send();
      expect(await failure(run)).toBe("Error: 対応していない Transfer-Encoding");
    },
  );

  it.each([
    ["Content-Length: 0\r\n\r\n", ""],
    ["Content-Length: 2\r\nContent-Length: 2\r\n\r\nhi", "hi"],
    ["Content-Length: 2\r\n\r\nhihi", "hi"],
    ["\r\nuntil-close", "until-close"],
  ])("本文の区切り: %j", async (rest, body) => {
    const response = await setup(`HTTP/1.1 200 OK\r\n${rest}`).send();
    expect(await read(response.body)).toBe(body);
  });

  it.each(["Content-Length: 2\r\nContent-Length: 3\r\n\r\nhi", "Content-Length: -1\r\n\r\n"])(
    "Content-Length の誤りは失敗にする: %j",
    async (rest) => {
      await expect(setup(`HTTP/1.1 200 OK\r\n${rest}`).send()).rejects.toThrow("Content-Length");
    },
  );

  it.each([
    ["短く閉じた", "Content-Length: 5\r\n\r\nhi", "close"],
    ["区切りの無い本文がリセットされた", "\r\nhi", "reset"],
  ] as const)("%s 応答は、本文の失敗にする", async (_, rest, end) => {
    const response = await setup({ chunks: [`HTTP/1.1 200 OK\r\n${rest}`], end }).send();
    await expect(read(response.body)).rejects.toThrow();
  });

  it.each([
    ["HEAD", "200 OK"],
    ["GET", "204 No Content"],
    ["GET", "205 Reset Content"],
    ["GET", "304 Not Modified"],
  ])("本文の無い応答は null にする: %s %s", async (method, status) => {
    const { send } = setup({
      chunks: [`HTTP/1.1 ${status}\r\nContent-Length: 9\r\n\r\n`],
      end: "open",
    });
    expect((await send({ method })).body).toBeNull();
  });

  it.each([
    "HTTP/1.1 101 Switching Protocols\r\n\r\n",
    "HTTP/2 200\r\n\r\n",
    "HTTP/1.1 200 OK\r\nbad header\r\n\r\n",
    "",
  ])("読めない応答は失敗にする: %j", async (text) => {
    await expect(setup(text).send()).rejects.toThrow();
  });

  it("頭の上限まで受け、超えると失敗する", async () => {
    const start = "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nx: ";
    const head_ = (size: number) => `${start}${"a".repeat(size - start.length - 4)}\r\n\r\n`;
    // constraint: fetchOver は終わりの空行を 1 バイト超えるまで受ける(出典: https://github.com/pithings/unkernel)
    await expect(setup(head_(65_536)).send()).resolves.toMatchObject({ status: 200 });
    await expect(setup(head_(65_538)).send()).rejects.toThrow();
  });
});

describe("中断", () => {
  it("接続を待つ間に中断できる", async () => {
    const vm = { ...createFakeVm().vm, connect: () => new Promise<never>(() => undefined) };
    const controller = new AbortController();
    const run = requestGuest(vm, 1, request, controller.signal);
    controller.abort(new Error("stop"));
    await expect(run).rejects.toThrow("stop");
  });

  it("頭の途中で中断すると、接続を切る", async () => {
    const { guest, send } = setup({ chunks: ["HTTP/1.1 200"], end: "open" });
    const controller = new AbortController();
    const run = send({}, controller.signal);
    await vi.waitFor(() => expect(guest.sent()).not.toBe(""));
    controller.abort(new Error("stop"));
    await expect(run).rejects.toThrow("stop");
    await vi.waitFor(() =>
      expect(guest.connections[0]).toMatchObject({ aborted: true, cancelled: true }),
    );
  });

  it("本文の途中で中断すると、読み出しが失敗し、接続を切る", async () => {
    const { guest, send } = setup({ chunks: ["HTTP/1.1 200 OK\r\n\r\npart"], end: "open" });
    const controller = new AbortController();
    const response = await send({}, controller.signal);
    const body = read(response.body);
    controller.abort(new Error("stop"));
    await expect(body).rejects.toThrow("stop");
    await vi.waitFor(() =>
      expect(guest.connections[0]).toMatchObject({ aborted: true, cancelled: true }),
    );
  });
});
