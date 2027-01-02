/** テストで使う偽物。全部のメンバーを既定値で埋め、テストが見るメンバーだけを差し替える。 */
import { createPendingReset } from "../../shared/store/pending-reset";
import { createStore } from "../../shared/store/store";
import type { SqlSession } from "./session.adapter";

const noop = () => {};
const done = async () => {};

/** すぐに使える状態の偽の SqlSession を作る。overrides に渡したメンバーだけを差し替える。 */
export const fakeSqlSession = (overrides: Partial<SqlSession> = {}): SqlSession => ({
  status: createStore({ kind: "ready" }),
  phase: createStore({ kind: "idle" }),
  fileName: "query.sql",
  query: createStore(""),
  running: createStore(false),
  executed: createStore(false),
  setQuery: noop,
  resets: createStore(0),
  load: done,
  execute: async () => ({ results: [], ms: 0 }),
  conflicted: createStore(false),
  otherTabSaved: createStore(false),
  checkOtherTab: async () => false,
  keepMine: done,
  loadOther: noop,
  canSave: true,
  saveFailed: createStore(false),
  savedAt: createStore(undefined),
  save: async () => "saved",
  hasSaved: createStore(false),
  databaseChanged: createStore(false),
  queryUnsaved: createStore(false),
  databaseWritten: createStore(false),
  inTransaction: createStore(false),
  reset: done,
  pendingReset: {
    ...createPendingReset({ isDirty: () => false, apply: done }),
    sqlQuery: createStore(undefined),
  },
  shown: createStore(undefined),
  databaseVersion: createStore(0),
  takeOver: async () => true,
  readSchema: async () => ({ schema: { tables: [] } }),
  ...overrides,
});
