import type { NodeRuntime } from "@fukuemon/node-runtime";
import type { WireProtocolDatabase } from "@fukuemon/sql-runtime";

import {
  type RelayLine,
  createRelayLineReader,
  errorResponse,
  formatRelayLine,
  fromBase64,
  toBase64,
} from "./relay/protocol";

/** 中継のスクリプトを、実行環境のディレクトリに書く名前。 */
const RELAY_FILE = "db-relay.mjs";

/** Node の実行環境と PGlite の間の DB 中継のハンドル。 */
export type DatabaseLink = {
  /** 中継のプロセスが待ち受けたときに解決する。その前に終了したときは失敗する。 */
  ready: Promise<void>;
  /** 中継のプロセスを止め、知っている接続を全て DB に閉じさせる。 */
  dispose: () => void;
};

/**
 * Node のコードから PGlite へのつなぎを張る。Node の実行環境に中継のスクリプトを起動させ、中継が出した行のメッセージを database に渡し、応答を中継の標準入力に返す。
 * DB を読み込めないときは、その接続に ErrorResponse を返して閉じる。
 *
 * @param node - 中継スクリプトを起動する Node 実行環境
 * @param database - ワイヤプロトコルのメッセージを処理する DB
 * @param options - 束ねた中継スクリプトの文字列と、待ち受ける Unix ドメインソケットのパス
 * @returns 待ち受け完了の Promise と破棄関数を持つハンドル
 */
export function linkNodeToDatabase(
  node: Pick<NodeRuntime, "startScript">,
  database: WireProtocolDatabase,
  { relaySource, socketPath }: { relaySource: string; socketPath: string },
): DatabaseLink {
  const connections = new Set<string>();
  let disposed = false;
  let stop: () => void = () => undefined;

  const closeAll = () => {
    for (const connection of connections) database.close(connection);
    connections.clear();
  };

  const ready = (async () => {
    const relay = await node.startScript(RELAY_FILE, relaySource, [socketPath]);
    const write = (line: RelayLine) => relay.write(formatRelayLine(line));
    let markReady: () => void = () => undefined;
    let failReady: (error: Error) => void = () => undefined;
    const started = new Promise<void>((resolve, reject) => {
      markReady = resolve;
      failReady = reject;
    });

    const relayMessage = async (connection: string, message: string) => {
      connections.add(connection);
      const response = await database.exchange(connection, fromBase64(message));
      if (disposed || !connections.has(connection)) return;
      if ("message" in response) {
        if (response.message.length > 0) write({ c: connection, m: toBase64(response.message) });
        return;
      }
      write({ c: connection, m: toBase64(errorResponse(response.error.message)) });
      write({ c: connection, close: true });
    };

    const unsubscribe = relay.output.subscribe(
      createRelayLineReader((line) => {
        if ("ready" in line) markReady();
        else if ("m" in line) void relayMessage(line.c, line.m);
        else if (connections.delete(line.c)) database.close(line.c);
      }),
    );
    stop = () => {
      unsubscribe();
      relay.kill();
    };
    if (disposed) stop();
    void relay.exit.then(
      (code) => {
        failReady(new Error(`DB の中継のプロセスが終了した: ${code}`));
        closeAll();
      },
      () => {
        failReady(new Error("DB の中継のプロセスが終了した"));
        closeAll();
      },
    );
    await started;
  })();

  return {
    ready,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stop();
      closeAll();
    },
  };
}
