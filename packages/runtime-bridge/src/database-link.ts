import type { NodeRuntime } from "@fukuemon/node-runtime";
import type { SqlDatabase, WireProtocolDatabase } from "@fukuemon/sql-runtime";
import { IN_USE, STOPPED, lastTransactionStatus } from "@fukuemon/sql-runtime/worker";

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

/** 中継が渡すメッセージの接続ごとの、DB の側の状態。 */
type Connection = {
  /** DB の応答を待っているメッセージの数。 */
  waiting: number;
  /** 最後に届いた ReadyForQuery のトランザクションの状態（`I`、`T`、`E`）。 */
  transaction: string;
  /** 最後の応答に ReadyForQuery が無い。Sync の前の拡張クエリの途中である。 */
  unsynced: boolean;
};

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
 * DB を別のタブに渡したときは、トランザクションの途中の接続を、Web Worker が止まったときは、Sync の前の拡張クエリの途中の接続も、ErrorResponse を返して閉じる。途中の変更は DB に残らないためである。
 * 閉じた接続から後で届いたメッセージは、DB に渡さない。
 *
 * @param node - 中継スクリプトを起動する Node 実行環境
 * @param database - ワイヤプロトコルのメッセージを処理し、稼働状態を知らせる DB
 * @param options - 束ねた中継スクリプトの文字列と、待ち受ける Unix ドメインソケットのパス
 * @returns 待ち受け完了の Promise と破棄関数を持つハンドル
 */
export function linkNodeToDatabase(
  node: Pick<NodeRuntime, "startScript">,
  database: WireProtocolDatabase & Pick<SqlDatabase, "status">,
  { relaySource, socketPath }: { relaySource: string; socketPath: string },
): DatabaseLink {
  const connections = new Map<string, Connection>();
  const dropped = new Set<string>();
  let disposed = false;
  let stop: () => void = () => undefined;
  let write: (line: RelayLine) => void = () => undefined;

  const closeAll = () => {
    for (const connection of connections.keys()) database.close(connection);
    connections.clear();
  };

  const drop = (connection: string, message: string) => {
    write({ c: connection, m: toBase64(errorResponse(message)) });
    write({ c: connection, close: true });
    connections.delete(connection);
    // constraint: 閉じた接続から後で届いたメッセージを DB に渡すと、取り消したトランザクションの続きが、外の文として確定する
    dropped.add(connection);
    database.close(connection);
  };

  /** DB が使えなくなっていて、接続が途中のまま応答を待っていないときに閉じる。応答を待つ接続は、応答が届いたときに呼び直す。 */
  const dropIfCut = (connection: string, { waiting, transaction, unsynced }: Connection) => {
    const { kind } = database.status.getSnapshot();
    if (waiting > 0 || (kind !== "switched" && kind !== "stopped")) return;
    // constraint: 切り替えでは、DB を渡す前の Sync が begin の無い拡張クエリを確定するので、途中と見なさない(packages/sql-runtime/src/worker/handler.ts の release)
    if (transaction === "I" && !(kind === "stopped" && unsynced)) return;
    drop(connection, kind === "switched" ? IN_USE : STOPPED);
  };

  const unsubscribeStatus = database.status.subscribe(() => {
    for (const [connection, state] of connections) dropIfCut(connection, state);
  });

  const ready = (async () => {
    const relay = await node.startScript(RELAY_FILE, relaySource, [socketPath]);
    write = (line) => relay.write(formatRelayLine(line));
    let markReady: () => void = () => undefined;
    let failReady: (error: Error) => void = () => undefined;
    const started = new Promise<void>((resolve, reject) => {
      markReady = resolve;
      failReady = reject;
    });

    const relayMessage = async (connection: string, message: string) => {
      if (dropped.has(connection)) return;
      const state = connections.get(connection) ?? {
        waiting: 0,
        transaction: "I",
        unsynced: false,
      };
      connections.set(connection, state);
      state.waiting += 1;
      const response = await database.exchange(connection, fromBase64(message));
      state.waiting -= 1;
      if (disposed || connections.get(connection) !== state) return;
      if (!("message" in response)) {
        drop(connection, response.error.message);
        return;
      }
      const status = lastTransactionStatus(response.message);
      state.transaction = status ?? state.transaction;
      state.unsynced = status === undefined;
      if (response.message.length > 0) write({ c: connection, m: toBase64(response.message) });
      dropIfCut(connection, state);
    };

    const unsubscribe = relay.output.subscribe(
      createRelayLineReader((line) => {
        if ("ready" in line) markReady();
        else if ("m" in line) void relayMessage(line.c, line.m);
        else if (!dropped.delete(line.c) && connections.delete(line.c)) database.close(line.c);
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
      unsubscribeStatus();
      stop();
      closeAll();
    },
  };
}
