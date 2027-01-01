import type { DatabaseStatus, Store } from "@fukuemon/sql-runtime";

import type { ResetFailure } from "../store/pending-reset";
import { isDatabaseUnavailable } from "./database-access.logic";

/** 「初期の状態に戻す」が失敗した直後に呼び、その理由を返す。DB を持たない画面では status を省く。 */
export const resetFailureOf = (status: Store<DatabaseStatus> | undefined): ResetFailure =>
  isDatabaseUnavailable(status?.getSnapshot()) ? "in-use" : "other";
