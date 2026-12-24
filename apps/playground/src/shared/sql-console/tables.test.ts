import type { DatabaseSchema } from "@fukuemon/sql-runtime";
import { describe, expect, it } from "vitest";

import { appendSelect, nextSchemaState } from "./tables";

describe("appendSelect", () => {
  it.each([
    ["入力欄が空のときは、その文だけにする", "", "SELECT * FROM todos LIMIT 100;"],
    ["空白だけのときも、その文だけにする", "  \n", "SELECT * FROM todos LIMIT 100;"],
    [
      "文があるときは、末尾に改行して足す",
      "SELECT 1;",
      "SELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "改行で終わるときは、改行を重ねずに足す",
      "SELECT 1;\n",
      "SELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "末尾にセミコロンが無い文のときは、セミコロンを補ってから足す",
      "SELECT 1",
      "SELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "末尾にセミコロンが無く改行で終わるときも、改行の前にセミコロンを補う",
      "SELECT 1\n",
      "SELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "行コメント付きの未終端文は、コメントの前にセミコロンを補う",
      "SELECT 1 -- memo",
      "SELECT 1; -- memo\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "行コメント付きの終端済み文には、セミコロンを重ねない",
      "SELECT 1; -- memo",
      "SELECT 1; -- memo\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "ブロックコメント付きの未終端文は、コメントの前にセミコロンを補う",
      "SELECT 1 /* memo */",
      "SELECT 1; /* memo */\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "入れ子のブロックコメント付きの未終端文も、コメントの前にセミコロンを補う",
      "SELECT 1 /* a /* b */ c */",
      "SELECT 1; /* a /* b */ c */\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "コメントだけのときは、先頭にセミコロンを付けない",
      "-- memo",
      "-- memo\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "文字列リテラル内のセミコロンは、文の終端とみなさない",
      "SELECT ';'",
      "SELECT ';';\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "E 文字列のエスケープされた引用符を越えて、末尾にセミコロンを補う",
      String.raw`SELECT E'a\'b'`,
      String.raw`SELECT E'a\'b';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "識別子に続く E'...' は通常の文字列として閉じ、末尾にセミコロンを補う",
      String.raw`SELECT fooE'a\'`,
      String.raw`SELECT fooE'a\';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "ドル引用内のセミコロンは、文の終端とみなさない",
      "SELECT $$a;$$",
      "SELECT $$a;$$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "ドル引用内の行コメント開始記号を、コメントと誤認しない（終端なし）",
      "SELECT $$--$$",
      "SELECT $$--$$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "ドル引用内の行コメント開始記号を、コメントと誤認しない（終端あり）",
      "SELECT $$--$$;",
      "SELECT $$--$$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "日本語のドル引用タグ内の行コメント開始記号を保つ（終端あり）",
      "SELECT $本文$--$本文$;",
      "SELECT $本文$--$本文$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "日本語のドル引用タグ内の行コメント開始記号を保つ（終端なし）",
      "SELECT $本文$--$本文$",
      "SELECT $本文$--$本文$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "絵文字のドル引用タグ内の行コメント開始記号を保つ",
      "SELECT $😀$--$😀$",
      "SELECT $😀$--$😀$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "未閉じの日本語ドル引用があるときは、誤った位置にセミコロンを挿まない",
      "SELECT $本文$unclosed",
      "SELECT $本文$unclosed\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "絵文字を含む識別子直後の $tag$ を、ドル引用と誤認しない",
      "SELECT 1 AS 😀$tag$",
      "SELECT 1 AS 😀$tag$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "絵文字を含む識別子直後の $本文$ を、ドル引用と誤認しない",
      "SELECT 1 AS 😀$本文$",
      "SELECT 1 AS 😀$本文$;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "末尾の全角空白は識別子の一部として扱い、その後ろにセミコロンを補う",
      "SELECT 1 AS a\u3000",
      "SELECT 1 AS a\u3000;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "改行を挟んで継続した E 文字列のエスケープを引き継ぐ（LF）",
      "SELECT E'a'\n" + String.raw`'b\'c'`,
      "SELECT E'a'\n" + String.raw`'b\'c';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "改行を挟んで継続した E 文字列のエスケープを引き継ぐ（CRLF）",
      "SELECT E'a'\r\n" + String.raw`'b\'c'`,
      "SELECT E'a'\r\n" + String.raw`'b\'c';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "コメントと改行を挟んで継続した E 文字列のエスケープを引き継ぐ",
      "SELECT E'a' -- c\n" + String.raw`'b\'c'`,
      "SELECT E'a' -- c\n" + String.raw`'b\'c';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "ブロックコメントを挟んだ単一引用を継続 E 文字列と誤認しない",
      "SELECT E'a' /* c */\n" + String.raw`'b\'`,
      "SELECT E'a' /* c */\n" + String.raw`'b\';` + "\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "CR 単独で行コメントを終え、後続の文の末尾にセミコロンを補う",
      "-- test\rSELECT 1",
      "-- test\rSELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "CRLF で行コメントを終え、後続の文の末尾にセミコロンを補う",
      "-- test\r\nSELECT 1",
      "-- test\r\nSELECT 1;\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "未閉じ文字列があるときは、誤った位置にセミコロンを挿まない",
      "SELECT 'unclosed",
      "SELECT 'unclosed\nSELECT * FROM todos LIMIT 100;",
    ],
    [
      "未閉じブロックコメントがあるときは、誤った位置にセミコロンを挿まない",
      "SELECT 1 /* unclosed",
      "SELECT 1 /* unclosed\nSELECT * FROM todos LIMIT 100;",
    ],
  ])("%s", (_, query, expected) => {
    expect(appendSelect(query, "todos")).toBe(expected);
  });

  it("空欄から 2 回続けて押したとき、どちらの文もセミコロンで終わる", () => {
    const first = appendSelect("", "users");
    const second = appendSelect(first, "orders");
    expect(second).toBe("SELECT * FROM users LIMIT 100;\nSELECT * FROM orders LIMIT 100;");
  });

  it("末尾にコメント行がある終端済みクエリへ 2 回続けて足しても、二重セミコロンにしない", () => {
    const initial =
      "select u.name, count(*) as orders\nfrom orders o\nlimit 10;\n\n-- 実行計画の例\n-- explain (analyze, buffers)\n";
    const first = appendSelect(initial, "users");
    const second = appendSelect(first, "orders");
    expect(second).toBe(
      `${initial}SELECT * FROM users LIMIT 100;\nSELECT * FROM orders LIMIT 100;`,
    );
  });

  it("引用符で囲んだ名前を、そのまま入れる", () => {
    expect(appendSelect("", '"Weird Name"')).toBe('SELECT * FROM "Weird Name" LIMIT 100;');
  });
});

describe("nextSchemaState", () => {
  const schema: DatabaseSchema = { tables: [] };

  it("読めたときは、読めたスキーマにする", () => {
    expect(nextSchemaState({ kind: "loading" }, { schema })).toStrictEqual({
      kind: "loaded",
      schema,
    });
  });

  it("読めなかったときは、前に読めたスキーマを残す", () => {
    const previous = { kind: "loaded", schema } as const;
    expect(nextSchemaState(previous, { error: { message: "x" } })).toBe(previous);
  });

  it("前に読めたスキーマが無くて読めなかったときは、failed にする", () => {
    expect(nextSchemaState({ kind: "loading" }, { error: { message: "x" } })).toStrictEqual({
      kind: "failed",
    });
  });
});
