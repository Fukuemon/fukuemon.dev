import type { DatabaseSchema, SchemaColumn } from "@fukuemon/sql-runtime";
import { describe, expect, it } from "vitest";

import { renderErDiagram } from "./er-diagram";

const column = (name: string, type: string, keys: Partial<SchemaColumn> = {}): SchemaColumn => ({
  name,
  type,
  notNull: false,
  primaryKey: false,
  foreignKey: false,
  ...keys,
});

const schema: DatabaseSchema = {
  tables: [
    {
      name: "todos",
      identifier: "todos",
      columns: [
        column("id", "integer", { primaryKey: true }),
        column("user_id", "integer", { foreignKey: true }),
        column("title", "character varying(20)"),
      ],
      foreignKeys: [
        {
          name: "todos_user_id_fkey",
          columns: ["user_id"],
          references: { table: "users", columns: ["id"] },
        },
      ],
    },
    {
      name: "users",
      identifier: "users",
      columns: [column("id", "integer", { primaryKey: true }), column("name", "text")],
      foreignKeys: [],
    },
  ],
};

const texts = (svg: string, className: string) =>
  [...svg.matchAll(new RegExp(`<text class="${className}"[^>]*>([^<]*)</text>`, "g"))].map(
    ([, text]) => text,
  );

describe("renderErDiagram", () => {
  it("テーブルごとに、テーブルの名前と、列の名前と型と主キーと外部キーを描く", () => {
    const svg = renderErDiagram(schema);
    expect(svg).toContain(">todos</text>");
    expect(svg).toContain(">users</text>");
    expect(texts(svg, "pele-er-name")).toEqual(["id", "user_id", "title", "id", "name"]);
    expect(texts(svg, "pele-er-type")).toEqual([
      "integer",
      "integer",
      "character varying(20)",
      "integer",
      "text",
    ]);
    expect(texts(svg, "pele-er-keys")).toEqual(["PK", "FK", "PK"]);
  });

  it("外部キーの制約ごとに、参照先と参照元を結ぶ線を引き、外部キーの列の名前を添える", () => {
    const svg = renderErDiagram(schema);
    expect(svg.match(/class="pele-edge /g)).toHaveLength(1);
    expect(svg).toContain(">user_id</text>");
  });

  it("参照先が見えるテーブルに無い外部キーは、線を描かない", () => {
    const [todos] = schema.tables;
    const svg = renderErDiagram({ tables: todos ? [todos] : [] });
    expect(svg).not.toContain('class="pele-edge ');
    expect(svg).toContain(">todos</text>");
  });

  it("列の無いテーブルと、自分を参照するテーブルも描く", () => {
    const svg = renderErDiagram({
      tables: [
        { name: "empty", identifier: "empty", columns: [], foreignKeys: [] },
        {
          name: "nodes",
          identifier: "nodes",
          columns: [
            column("id", "integer", { primaryKey: true }),
            column("parent_id", "integer", { foreignKey: true }),
          ],
          foreignKeys: [
            {
              name: "nodes_parent_id_fkey",
              columns: ["parent_id"],
              references: { table: "nodes", columns: ["id"] },
            },
          ],
        },
      ],
    });
    expect(svg).toContain(">empty</text>");
    expect(svg.match(/class="pele-edge /g)).toHaveLength(1);
  });

  it("名前の記号は、SVG の要素にせず文字として描く", () => {
    const svg = renderErDiagram({
      tables: [
        {
          name: "a&b",
          identifier: '"a&b"',
          columns: [column("<img src=x onerror=alert(1)>", "text")],
          foreignKeys: [],
        },
      ],
    });
    expect(svg).toContain("a&amp;b");
    expect(svg).not.toContain("<img");
    expect(svg).not.toContain("onerror=alert");
  });
});
