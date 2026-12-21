import { useStore } from "../../shared/store/useStore";
import type { SqlSession } from "./session.adapter";

/** SQL だけの画面が出す、SqlSession の store の今の値。どれかの値が変わると描き直す。 */
export function useSqlSessionState(session: SqlSession) {
  return {
    query: useStore(session.query),
    resets: useStore(session.resets),
    running: useStore(session.running),
    phase: useStore(session.phase),
    saveFailed: useStore(session.saveFailed),
    shown: useStore(session.shown),
    queryUnsaved: useStore(session.queryUnsaved),
    databaseWritten: useStore(session.databaseWritten),
    inTransaction: useStore(session.inTransaction),
    databaseVersion: useStore(session.databaseVersion),
  };
}
