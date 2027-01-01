import type { DatabaseStatus } from "@fukuemon/sql-runtime";

/** このタブが、ほかのタブに取られていて DB を使えない状態なら true を返す。DB を持たない画面では status を省く。 */
export const isDatabaseUnavailable = (status: DatabaseStatus | undefined): boolean =>
  status?.kind === "in-use";
