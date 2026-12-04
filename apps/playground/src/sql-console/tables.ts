import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { useCallback, useEffect, useState } from "react";

/**
 * テーブルの名前を押したときに、入力欄の SQL の末尾に `SELECT * FROM <テーブル> LIMIT 100` を足した SQL を返す。
 * 入力欄が空白だけのときは、その文だけにする。書きかけの文は消さず、改行してから足す。
 */
export function appendSelect(query: string, identifier: string): string {
  const statement = `SELECT * FROM ${identifier} LIMIT 100`;
  if (query.trim() === "") return statement;
  return `${query}${query.endsWith("\n") ? "" : "\n"}${statement}`;
}

export type SchemaState =
  | { kind: "loading" }
  | { kind: "loaded"; schema: DatabaseSchema }
  | { kind: "failed" };

/** 読み終えたときの一覧の状態。読めなかったときは、前に読めたスキーマを残す。 */
export function nextSchemaState(previous: SchemaState, response: SchemaResponse): SchemaState {
  if ("schema" in response) return { kind: "loaded", schema: response.schema };
  return previous.kind === "loaded" ? previous : { kind: "failed" };
}

/**
 * DB のスキーマを読み、version が変わるたびに読み直す。読み直している間と読めなかったときは、前に読めたスキーマを残す。
 * 前のスキーマが無いときは、読む間を loading、読めなかったときを failed にする。後から始めた読み込みの結果だけを使う。
 */
export function useSchema(read: () => Promise<SchemaResponse>, version: number): SchemaState {
  const [state, setState] = useState<SchemaState>({ kind: "loading" });
  useEffect(() => {
    let current = true;
    void read()
      .catch((error: unknown): SchemaResponse => ({ error: { message: String(error) } }))
      .then((response) => {
        if (!current) return;
        setState((previous) => nextSchemaState(previous, response));
      });
    return () => {
      current = false;
    };
  }, [read, version]);
  return state;
}

/** 列を開いたテーブルの名前と、開閉を替える関数。テーブルの一覧を出し直しても開いたままにするため、一覧を置く側で持つ。 */
export function useOpenTables(): [ReadonlySet<string>, (name: string) => void] {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((name: string) => {
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  }, []);
  return [open, toggle];
}
