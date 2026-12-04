import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { useEffect, useState } from "react";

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
    void read().then((response) => {
      if (!current) return;
      setState((previous) => nextSchemaState(previous, response));
    });
    return () => {
      current = false;
    };
  }, [read, version]);
  return state;
}
