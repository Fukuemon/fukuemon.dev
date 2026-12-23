/** 1 バイトを 1 文字にした文字列と、バイト列を相互に変換する。 */
export const latin1Bytes = (text: string) =>
  Uint8Array.from(text, (character) => character.charCodeAt(0));
export const latin1Text = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

/** 応答のバイト列。全部を読んだ後は、閉じるか、開いたままにするか、リセットする。 */
export type FakeReply = { chunks: (string | Uint8Array)[]; end?: "close" | "open" | "reset" };

export type FakeConnection = {
  port: number;
  written: Uint8Array[];
  /** 書き口を abort したか。 */
  aborted: boolean;
  /** 読み口を cancel したか。 */
  cancelled: boolean;
};

function createSocket(connection: FakeConnection, reply: (request: string) => FakeReply) {
  let answer: (value: FakeReply) => void = () => undefined;
  const answered = new Promise<FakeReply>((resolve) => (answer = resolve));
  let at = 0;
  return {
    readable: new ReadableStream<Uint8Array>(
      {
        pull: async (controller) => {
          const { chunks, end = "close" } = await answered;
          const chunk = chunks[at++];
          if (chunk !== undefined) {
            controller.enqueue(typeof chunk === "string" ? latin1Bytes(chunk) : chunk.slice());
          } else if (end === "close") controller.close();
          else if (end === "reset") controller.error(new Error("reset"));
          else await new Promise(() => undefined);
        },
        cancel: () => void (connection.cancelled = true),
      },
      { highWaterMark: 0 },
    ),
    writable: new WritableStream<Uint8Array>({
      write: (chunk) => {
        connection.written.push(chunk);
        if (connection.written.length === 1) answer(reply(latin1Text(chunk)));
      },
      abort: () => void (connection.aborted = true),
    }),
    close: async () => undefined,
  };
}

/**
 * ゲストのサーバーの偽物。最初に書かれた内容で応答を決め、接続ごとに書かれたバイト列を残す。
 */
export function createFakeGuest(reply: (request: string) => FakeReply) {
  const connections: FakeConnection[] = [];
  return {
    connections,
    connect: async (port: number) => {
      const connection = { port, written: [], aborted: false, cancelled: false };
      connections.push(connection);
      return createSocket(connection, reply);
    },
    /** 接続に書かれた全部の内容。 */
    sent: (index = 0) =>
      (connections[index]?.written ?? []).map((chunk) => latin1Text(chunk)).join(""),
  };
}
