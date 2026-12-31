// oxlint-disable-next-line typescript/triple-slash-reference -- このファイルを import する apps/playground の tsc にも、?bundle の型を読ませる
/// <reference path="./bundle-modules.d.ts" />
import { DATABASE_SOCKET_PATH, type NodeRuntime } from "@fukuemon/node-runtime";
import type { SqlDatabase, WireProtocolDatabase } from "@fukuemon/sql-runtime";

import { type DatabaseLink, linkNodeToDatabase } from "./database-link";
// oxlint-disable-next-line import/default -- vite.ts の runtimeScripts が、束ねた文字列を default で返す
import relaySource from "./relay/main.ts?bundle";

/** 登録できる実行環境。種類ごとに、つなぎが使うインターフェースを持つ。 */
export type Runtimes = {
  node: Pick<NodeRuntime, "startScript">;
  sql: SqlDatabase & WireProtocolDatabase;
};

/** 実行環境を登録し、組になった実行環境の間のつなぎを管理するインターフェース。 */
export type RuntimeBridge = {
  /** 実行環境を登録し、両方が登録された組のつなぎを張る。同じ種類を登録し直すと、前のものを外す。返す関数で外す。 */
  register: <K extends keyof Runtimes>(kind: K, runtime: Runtimes[K]) => () => void;
  /** 張っているつなぎが使えるようになるのを待つ。張れなかったつなぎは、ログに出して待つのをやめる。 */
  ready: () => Promise<void>;
  /** 全てのつなぎを外す。 */
  dispose: () => void;
};

/**
 * 実行環境を登録するインターフェース。実行環境の間の要求は、全てここで張る接続を通る。
 * 今の接続は、Node のコードから PGlite への接続（node と sql の組）だけである。
 *
 * @param options - 差し替える中継スクリプトの文字列。省くとバンドル済みの中継スクリプトを使う
 * @returns 実行環境の登録・待機・破棄を行うブリッジ
 * @example
 * const bridge = createRuntimeBridge();
 * const unregisterSql = bridge.register("sql", database);
 * const unregisterNode = bridge.register("node", nodeRuntime);
 * await bridge.ready();
 * unregisterNode();
 * unregisterSql();
 */
export function createRuntimeBridge({
  relay = relaySource,
}: { relay?: string } = {}): RuntimeBridge {
  const registered: Partial<Runtimes> = {};
  let link: DatabaseLink | undefined;

  const unlink = () => {
    link?.dispose();
    link = undefined;
  };

  const relink = () => {
    unlink();
    const { node, sql } = registered;
    if (!node || !sql) return;
    link = linkNodeToDatabase(node, sql, { relaySource: relay, socketPath: DATABASE_SOCKET_PATH });
    link.ready.catch((error: unknown) => console.error("DB のつなぎを張れない", error));
  };

  return {
    register: (kind, runtime) => {
      registered[kind] = runtime;
      relink();
      return () => {
        if (registered[kind] !== runtime) return;
        delete registered[kind];
        relink();
      };
    },
    ready: async () => {
      await link?.ready.catch(() => undefined);
    },
    dispose: () => {
      unlink();
      delete registered.node;
      delete registered.sql;
    },
  };
}
