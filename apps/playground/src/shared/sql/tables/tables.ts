import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { useCallback, useEffect, useState } from "react";

type TrailingSql =
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "terminated" }>
  | Readonly<{ kind: "unterminated"; at: number }>
  | Readonly<{ kind: "unclosed" }>;

const SQL_EMPTY_PATTERN = /^[ \t\n\r\f\v]*$/;
const SQL_WHITESPACE_PATTERN = /[ \t\n\r\f\v]/;
const ASCII_IDENT_START_PATTERN = /[A-Za-z_]/;
const ASCII_IDENT_CONT_PATTERN = /[A-Za-z0-9_$]/;
const DOLLAR_TAG_PATTERN = /\$(?:[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_\u{80}-\u{10FFFF}]*)?\$/uy;
const NON_ASCII_MIN_CODE = 0x80;
const LINE_COMMENT_START_LENGTH = 2;
const BLOCK_COMMENT_DELIMITER_LENGTH = 2;
const ESCAPE_STEP = 2;

const isIdentStart = (sql: string, index: number): boolean =>
  sql.charCodeAt(index) >= NON_ASCII_MIN_CODE || ASCII_IDENT_START_PATTERN.test(sql[index] ?? "");

const isIdentCont = (sql: string, index: number): boolean =>
  sql.charCodeAt(index) >= NON_ASCII_MIN_CODE || ASCII_IDENT_CONT_PATTERN.test(sql[index] ?? "");

const skipIdentifier = (sql: string, start: number): number => {
  let index = start + 1;
  while (index < sql.length && isIdentCont(sql, index)) {
    index += 1;
  }
  return index;
};

const skipLineComment = (sql: string, start: number): number => {
  let index = start + LINE_COMMENT_START_LENGTH;
  while (index < sql.length && sql[index] !== "\n" && sql[index] !== "\r") {
    index += 1;
  }
  return index;
};

const skipBlockComment = (sql: string, start: number): number | undefined => {
  let depth = 1;
  let index = start + BLOCK_COMMENT_DELIMITER_LENGTH;
  while (index < sql.length && depth > 0) {
    if (sql[index] === "/" && sql[index + 1] === "*") {
      depth += 1;
      index += BLOCK_COMMENT_DELIMITER_LENGTH;
    } else if (sql[index] === "*" && sql[index + 1] === "/") {
      depth -= 1;
      index += BLOCK_COMMENT_DELIMITER_LENGTH;
    } else {
      index += 1;
    }
  }
  return depth === 0 ? index : undefined;
};

const skipSingleQuoted = (sql: string, start: number): number | undefined => {
  let index = start + 1;
  while (index < sql.length) {
    if (sql[index] === "'") {
      if (sql[index + 1] === "'") {
        index += ESCAPE_STEP;
      } else {
        return index;
      }
    } else {
      index += 1;
    }
  }
  return undefined;
};

const skipEscapeSingleQuoted = (sql: string, start: number): number | undefined => {
  let index = start + 1;
  while (index < sql.length) {
    if (sql[index] === "\\") {
      index += ESCAPE_STEP;
    } else if (sql[index] === "'") {
      if (sql[index + 1] === "'") {
        index += ESCAPE_STEP;
      } else {
        return index;
      }
    } else {
      index += 1;
    }
  }
  return undefined;
};

const skipDoubleQuoted = (sql: string, start: number): number | undefined => {
  let index = start + 1;
  while (index < sql.length) {
    if (sql[index] === '"') {
      if (sql[index + 1] === '"') {
        index += ESCAPE_STEP;
      } else {
        return index;
      }
    } else {
      index += 1;
    }
  }
  return undefined;
};

const matchDollarTag = (sql: string, start: number): string | undefined => {
  DOLLAR_TAG_PATTERN.lastIndex = start;
  return DOLLAR_TAG_PATTERN.exec(sql)?.[0];
};

const inspectTrailingSql = (sql: string): TrailingSql => {
  let lastCodeAt: number | undefined;
  let lastCodeChar: string | undefined;
  let continuedEscapeString: boolean = false;
  let sawLineBreak: boolean = false;
  let index = 0;

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];
    if (char === undefined) break;

    if (SQL_WHITESPACE_PATTERN.test(char)) {
      if (char === "\n" || char === "\r") sawLineBreak = true;
      index += 1;
      continue;
    }
    if (char === "-" && next === "-") {
      index = skipLineComment(sql, index);
      continue;
    }
    if (char === "/" && next === "*") {
      const end = skipBlockComment(sql, index);
      if (end === undefined) return { kind: "unclosed" };
      continuedEscapeString = false;
      sawLineBreak = false;
      index = end;
      continue;
    }
    if (isIdentStart(sql, index)) {
      const end = skipIdentifier(sql, index);
      const word = sql.slice(index, end);
      if ((word === "E" || word === "e") && sql[end] === "'") {
        const closeAt = skipEscapeSingleQuoted(sql, end);
        if (closeAt === undefined) return { kind: "unclosed" };
        lastCodeAt = closeAt;
        lastCodeChar = "'";
        continuedEscapeString = true;
        sawLineBreak = false;
        index = closeAt + 1;
        continue;
      }
      continuedEscapeString = false;
      sawLineBreak = false;
      lastCodeAt = end - 1;
      lastCodeChar = sql[end - 1];
      index = end;
      continue;
    }
    if (char === "'") {
      const isEscape: boolean = continuedEscapeString && sawLineBreak;
      const closeAt = isEscape ? skipEscapeSingleQuoted(sql, index) : skipSingleQuoted(sql, index);
      if (closeAt === undefined) return { kind: "unclosed" };
      lastCodeAt = closeAt;
      lastCodeChar = "'";
      continuedEscapeString = isEscape;
      sawLineBreak = false;
      index = closeAt + 1;
      continue;
    }
    if (char === '"') {
      const closeAt = skipDoubleQuoted(sql, index);
      if (closeAt === undefined) return { kind: "unclosed" };
      continuedEscapeString = false;
      sawLineBreak = false;
      lastCodeAt = closeAt;
      lastCodeChar = '"';
      index = closeAt + 1;
      continue;
    }
    if (char === "$") {
      const tag = matchDollarTag(sql, index);
      if (tag !== undefined) {
        const closeAt = sql.indexOf(tag, index + tag.length);
        if (closeAt === -1) return { kind: "unclosed" };
        const end = closeAt + tag.length;
        continuedEscapeString = false;
        sawLineBreak = false;
        lastCodeAt = end - 1;
        lastCodeChar = "$";
        index = end;
        continue;
      }
    }

    continuedEscapeString = false;
    sawLineBreak = false;
    lastCodeAt = index;
    lastCodeChar = char;
    index += 1;
  }

  if (lastCodeAt === undefined) return { kind: "empty" };
  if (lastCodeChar === ";") return { kind: "terminated" };
  return { kind: "unterminated", at: lastCodeAt };
};

/**
 * テーブルの名前を押したときに、入力欄の SQL の末尾に `SELECT * FROM <テーブル> LIMIT 100;` を足した SQL を返す。
 * 既存の SQL の末尾（末尾の空白とコメントを除く）にセミコロンが無ければ、最後のコード文字の直後に `;` を補う。
 *
 * @param query 現在の入力欄の SQL 文字列
 * @param identifier SQL にそのまま埋め込むテーブル識別子（必要に応じて引用符で囲み済み）
 * @returns 末尾に `;` 付きの `SELECT` 文を足した SQL 文字列
 * @remarks 未閉じの文字列リテラルやブロックコメントがある場合は、元の入力に `;` を挿入せず改行して追記するため、追記した文も未閉じの引用やコメントの内側に入る場合がある。
 * @example
 * appendSelect("SELECT 1", "todos");
 * // => "SELECT 1;\nSELECT * FROM todos LIMIT 100;"
 */
export function appendSelect(query: string, identifier: string): string {
  const statement = `SELECT * FROM ${identifier} LIMIT 100;`;
  if (SQL_EMPTY_PATTERN.test(query)) return statement;

  const separator = query.endsWith("\n") ? "" : "\n";
  const trailing = inspectTrailingSql(query);
  switch (trailing.kind) {
    case "unterminated":
      return `${query.slice(0, trailing.at + 1)};${query.slice(trailing.at + 1)}${separator}${statement}`;
    case "empty":
    case "terminated":
    case "unclosed":
      return `${query}${separator}${statement}`;
  }
}

/** テーブルの一覧の読み込みの状態。failed になるのは、前に読めたスキーマが無いときだけである。 */
export type SchemaState =
  | { kind: "loading" }
  | { kind: "loaded"; schema: DatabaseSchema }
  | { kind: "failed" };

/** 読み終えたときの一覧の状態。読めなかったときは、前に読めたスキーマを残す。 */
export function nextSchemaState(previous: SchemaState, response: SchemaResponse): SchemaState {
  if ("schema" in response) return { kind: "loaded", schema: response.schema };
  return previous.kind === "loaded" ? previous : { kind: "failed" };
}

const schemas = new WeakMap<object, SchemaState>();

/** owner ごとに覚えた一覧の状態。まだ読んでいないときは loading を返す。 */
function rememberedSchema(owner: object): SchemaState {
  return schemas.get(owner) ?? { kind: "loading" };
}

/** 読み終えた結果を owner ごとに覚え、次の一覧の状態を返す。 */
function rememberSchema(owner: object, response: SchemaResponse): SchemaState {
  const next = nextSchemaState(rememberedSchema(owner), response);
  schemas.set(owner, next);
  return next;
}

/**
 * DB のスキーマを読み、version が変わるたびに読み直す。読み直している間と読めなかったときは、前に読めたスキーマを残す。
 * 前のスキーマが無いときは、読む間を loading、読めなかったときを failed にする。後から始めた読み込みの結果だけを使う。
 * 読んだ結果は owner（DB か、SQL だけの画面の session）ごとにコンポーネントの外で覚え、一覧を閉じるか配置が替わって作り直しても残す。
 * unavailable が true から false に変わったときは、version が同じでも読み直す。使える状態で出し直すか読み直す間は、覚えた failed を loading にする。
 * false から true に変わっただけでは読み直さない。読むと DB のロックを要求するためである。
 * paused の間は、unavailable が false に変わったことによる読み直しを始めず、false に戻ってから読む。
 */
export function useSchema(
  read: () => Promise<SchemaResponse>,
  version: number,
  owner: object,
  unavailable = false,
  paused = false,
): SchemaState {
  const [state, setState] = useState<SchemaState>(() => {
    const remembered = rememberedSchema(owner);
    return remembered.kind === "failed" && !unavailable ? { kind: "loading" } : remembered;
  });
  const [seen, setSeen] = useState({ unavailable, version, regained: 0 });
  // constraint: 戻しの確定の途中で読むと、書き換えの判定が済んでいない扱いになり、確定が確認に替わる
  const held = unavailable || (paused && seen.unavailable);
  // constraint: effect で替えると、読み直す前の描画に失敗の文が出るので、描画の途中で替える
  if (seen.unavailable !== held || seen.version !== version) {
    const regained = seen.regained + (seen.unavailable && !held ? 1 : 0);
    setSeen({ unavailable: held, version, regained });
  }
  const rereads = seen.unavailable || seen.version !== version;
  if (!unavailable && rereads && state.kind === "failed") setState({ kind: "loading" });
  useEffect(() => {
    let current = true;
    void read()
      .catch((error: unknown): SchemaResponse => ({ error: { message: String(error) } }))
      .then((response) => {
        if (current) setState(rememberSchema(owner, response));
      });
    return () => {
      current = false;
    };
  }, [read, version, owner, seen.regained]);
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
