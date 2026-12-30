import type { RuntimeBridge } from "@fukuemon/runtime-bridge";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";

import { createDatabaseWrittenMark } from "../../../../infrastructure/persistence/database-written-mark";
import type { NodeProject } from "../session-state.logic";
import {
  type WatchedDatabase,
  watchDatabaseWrites,
} from "../../../../infrastructure/database/database-write-watch.adapter";

/** 埋め込みの ID ごとに、DB を IndexedDB に保存する名前。デフォルトのプロジェクトは保存しない。 */
export const databaseStorageName = (embedId: string | undefined) =>
  embedId === undefined ? undefined : `node/${embedId}`;

/**
 * DB を使うプロジェクトのときだけ、Node のコードと SQL のペインが共有するページの PGlite を作り、実行環境のつなぎに sql として登録する。
 * 返す DB は、書き換えと未確定のトランザクションを追う。DB を使わないプロジェクトでは undefined を返す。
 */
export function createSessionDatabase({
  project,
  embedId,
  createDatabase,
  bridge,
}: {
  project: NodeProject;
  embedId: string | undefined;
  createDatabase: (options: { initialSql?: string; storageName?: string }) => WorkerSqlDatabase;
  bridge: RuntimeBridge;
}): WatchedDatabase | undefined {
  if (project.database !== true) return undefined;
  const storageName = databaseStorageName(embedId);
  const database = watchDatabaseWrites(
    createDatabase({
      ...(project.initialSql !== undefined && { initialSql: project.initialSql }),
      ...(storageName !== undefined && { storageName }),
    }),
    storageName === undefined ? undefined : createDatabaseWrittenMark(storageName),
  );
  bridge.register("sql", database);
  return database;
}
