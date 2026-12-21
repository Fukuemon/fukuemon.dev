import { describe, expect, it } from "vitest";

import {
  RELAY_PREFIX,
  type RelayLine,
  createMessageFramer,
  createRelayLineReader,
  errorResponse,
  formatRelayLine,
  fromBase64,
  parseRelayLine,
  toBase64,
} from "./protocol";

const encoder = new TextEncoder();

function startup(): Uint8Array {
  const params = encoder.encode("user\0postgres\0\0");
  const out = new Uint8Array(8 + params.length);
  new DataView(out.buffer).setInt32(0, out.length);
  new DataView(out.buffer).setInt32(4, 196_608);
  out.set(params, 8);
  return out;
}

function request(code: number, length = 8): Uint8Array {
  const out = new Uint8Array(length);
  new DataView(out.buffer).setInt32(0, length);
  new DataView(out.buffer).setInt32(4, code);
  return out;
}

function query(sql: string): Uint8Array {
  const body = encoder.encode(`${sql}\0`);
  const out = new Uint8Array(5 + body.length);
  out[0] = 0x51;
  new DataView(out.buffer).setInt32(1, 4 + body.length);
  out.set(body, 5);
  return out;
}

const kinds = (events: ReturnType<ReturnType<typeof createMessageFramer>>) =>
  events.map((event) => (event.kind === "message" ? Array.from(event.bytes) : event.kind));

describe("createMessageFramer", () => {
  it("1 バイトずつ届いた開始のメッセージとクエリを、1 つずつのメッセージに組み直す", () => {
    const frame = createMessageFramer();
    const bytes = [...startup(), ...query("select 1")];
    const events = bytes.flatMap((byte) => frame(Uint8Array.of(byte)));
    expect(kinds(events)).toStrictEqual([Array.from(startup()), Array.from(query("select 1"))]);
  });

  it("1 回で届いた複数のメッセージを、分けて返す", () => {
    const frame = createMessageFramer();
    const events = frame(new Uint8Array([...startup(), ...query("a"), ...query("b")]));
    expect(events).toHaveLength(3);
  });

  it("開始のメッセージの前の SSLRequest と GSSENCRequest を、ssl-request にする", () => {
    const frame = createMessageFramer();
    expect(
      kinds(frame(new Uint8Array([...request(80_877_103), ...request(80_877_104)]))),
    ).toStrictEqual(["ssl-request", "ssl-request"]);
  });

  it("CancelRequest を、cancel-request にし、メッセージとして渡さない", () => {
    const frame = createMessageFramer();
    expect(kinds(frame(request(80_877_102, 16)))).toStrictEqual(["cancel-request"]);
  });

  it("長さが壊れたメッセージは invalid を返し、その後の分を読まない", () => {
    const frame = createMessageFramer();
    frame(startup());
    const broken = new Uint8Array([0x51, 0, 0, 0, 1]);
    expect({
      first: kinds(frame(broken)),
      after: kinds(frame(query("select 1"))),
    }).toStrictEqual({ first: ["invalid"], after: [] });
  });

  it("開始のメッセージの長さが 8 未満なら invalid を返す", () => {
    const frame = createMessageFramer();
    expect(kinds(frame(new Uint8Array([0, 0, 0, 4, 0, 0, 0, 0])))).toStrictEqual(["invalid"]);
  });
});

describe("parseRelayLine と formatRelayLine", () => {
  it.each<RelayLine>([{ ready: true }, { c: "1", m: "AAE=" }, { c: "2", close: true }])(
    "%j を 1 行にして読み直すと、同じ値になる",
    (line) => {
      const text = formatRelayLine(line);
      expect({ newline: text.endsWith("\n"), parsed: parseRelayLine(text) }).toStrictEqual({
        newline: true,
        parsed: line,
      });
    },
  );

  it.each(["", "{", "null", "1", '{"c":1,"m":"x"}', '{"c":"1"}', '{"c":"1","close":false}'])(
    "形に合わない行 %j は、undefined を返す",
    (text) => {
      expect(parseRelayLine(text)).toBeUndefined();
    },
  );
});

describe("toBase64 と fromBase64", () => {
  it("大きなバイト列も、往復で変わらない", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, index) => index % 256);
    expect(fromBase64(toBase64(bytes))).toStrictEqual(bytes);
  });
});

describe("createRelayLineReader", () => {
  it("頭の付いた行だけを読み、分かれて届いた行と CRLF を扱い、エコーと形に合わない行を捨てる", () => {
    const lines: RelayLine[] = [];
    const read = createRelayLineReader((line) => lines.push(line));
    read('{"c":"1","m":"QQ=="}\n');
    read(`${RELAY_PREFIX}{"c":"1",`);
    read('"m":"QQ=="}\r\n');
    read(`${RELAY_PREFIX}{oops}\n${RELAY_PREFIX}{"ready":true}\n`);
    expect(lines).toStrictEqual([{ c: "1", m: "QQ==" }, { ready: true }]);
  });

  it("細かく切れて届いた数 MB の行を、1 行にする。CRLF の \\r と \\n が別の chunk でも、\\r を外す", () => {
    const m = "A".repeat(5 * 1024 * 1024);
    const text = `${RELAY_PREFIX}${JSON.stringify({ c: "1", m })}`;
    const lines: RelayLine[] = [];
    const read = createRelayLineReader((line) => lines.push(line));
    for (let at = 0; at < text.length; at += 64 * 1024) read(text.slice(at, at + 64 * 1024));
    read("\r");
    read("\n");
    expect(lines.map((line) => "m" in line && line.m.length)).toStrictEqual([m.length]);
  });
});

describe("errorResponse", () => {
  it("重大度、SQLSTATE、メッセージを持つ ErrorResponse を返す", () => {
    const bytes = errorResponse("DB を読み込めません");
    const view = new DataView(bytes.buffer);
    const body = new TextDecoder().decode(bytes.subarray(5));
    expect({
      type: String.fromCharCode(bytes[0] ?? 0),
      length: view.getInt32(1),
      body,
    }).toStrictEqual({
      type: "E",
      length: bytes.length - 1,
      body: "SERROR\0VERROR\0C08006\0MDB を読み込めません\0\0",
    });
  });
});
