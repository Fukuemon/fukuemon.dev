import type { DatabaseSchema, SchemaColumn, SchemaTable } from "@fukuemon/sql-runtime";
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

/** テーブル。OID は名前と同じ文にし、外部キーは [列, 参照先の OID] で書く。 */
const table = (
  name: string,
  columns: SchemaColumn[],
  foreignKeys: [string, string][] = [],
): SchemaTable => ({
  name,
  identifier: name,
  oid: name,
  columns,
  foreignKeys: foreignKeys.map(([from, oid]) => ({
    name: `${name}_${from}_fkey`,
    columns: [from],
    references: { table: oid.split(".").at(-1) ?? oid, oid, columns: ["id"] },
  })),
});

const id = column("id", "integer", { primaryKey: true });
const foreignKey = (name: string) => column(name, "integer", { foreignKey: true });

const schema: DatabaseSchema = {
  tables: [
    table(
      "todos",
      [id, foreignKey("user_id"), column("title", "character varying(20)")],
      [["user_id", "users"]],
    ),
    table("users", [id, column("name", "text")]),
  ],
};

const unescape = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

/** class の text の要素の中の文字。tspan に分かれていても、つないだ文字にする。 */
const texts = (svg: string, className: string) =>
  [...svg.matchAll(new RegExp(`<text class="${className}"[^>]*>(.*?)</text>`, "g"))].map(
    ([, inner = ""]) => unescape(inner.replace(/<[^>]*>/g, "")),
  );

/** 線ごとの、参照先と参照元のテーブルの番号と、線に添えた文字。 */
const edges = (svg: string) =>
  [
    ...svg.matchAll(
      /<g class="pele-edge-label" data-id="id_entity-t(\d+)-\d+_entity-t(\d+)-\d+_\d+">.*?<text[^>]*>(.*?)<\/text>/g,
    ),
  ].map(([, parent, child, label = ""]) => ({
    parent: Number(parent),
    child: Number(child),
    label: unescape(label),
  }));

describe("renderErDiagram", () => {
  it("テーブルごとに、テーブルの名前と、列の名前と型と主キーと外部キーを描く", () => {
    const svg = renderErDiagram(schema);
    expect(texts(svg, "pele-label")).toEqual(["todos", "users"]);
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
    expect(edges(renderErDiagram(schema))).toEqual([{ parent: 1, child: 0, label: "user_id" }]);
  });

  it("外部キーの列の名前が仮の名前と同じでも、線ごとに正しい列の名前を添える", () => {
    const svg = renderErDiagram({
      tables: [
        table("child_a", [foreignKey("r1")], [["r1", "parents"]]),
        table("child_b", [foreignKey("parent_id")], [["parent_id", "parents"]]),
        table("parents", [id]),
      ],
    });
    expect(edges(svg)).toEqual([
      { parent: 2, child: 0, label: "r1" },
      { parent: 2, child: 1, label: "parent_id" },
    ]);
  });

  it("参照先が見えるテーブルに無い外部キーは、同じ名前のテーブルがあっても線を描かない", () => {
    const svg = renderErDiagram({
      tables: [
        table("child", [foreignKey("parent_id")], [["parent_id", "hidden.parents"]]),
        table("parents", [id]),
      ],
    });
    expect(edges(svg)).toEqual([]);
    expect(texts(svg, "pele-label")).toEqual(["child", "parents"]);
  });

  it("列の無いテーブルと、自分を参照するテーブルも描く", () => {
    const svg = renderErDiagram({
      tables: [
        table("empty", []),
        table("nodes", [id, foreignKey("parent_id")], [["parent_id", "nodes"]]),
      ],
    });
    expect(texts(svg, "pele-label")).toEqual(["empty", "nodes"]);
    expect(edges(svg)).toEqual([{ parent: 1, child: 1, label: "parent_id" }]);
  });

  it("記号を含む名前を、装飾にせず、文字のまま描く", () => {
    const names = ["<b>x</b>", "**y**", "a&b", "#lt;", "[l](javascript:x)", "<img src=x>"];
    const svg = renderErDiagram({
      tables: [
        table(
          "<b>t</b>",
          names.map((name) => column(name, "**t**")),
          [["**y**", "<b>t</b>"]],
        ),
      ],
    });
    expect(texts(svg, "pele-label")).toEqual(["<b>t</b>"]);
    expect(texts(svg, "pele-er-name")).toEqual(names);
    expect(texts(svg, "pele-er-type")).toEqual(names.map(() => "**t**"));
    expect(edges(svg).map(({ label }) => label)).toEqual(["**y**"]);
    expect(svg).not.toMatch(/<(img|b|a|script|foreignObject)[\s>]/);
    expect(svg).not.toContain('font-weight="var(--_w)"');
  });

  it("名前の前後と間の空白を詰めずに描く", () => {
    const svg = renderErDiagram({
      tables: [
        table(" spaced ", [
          column(" key ", "integer", { primaryKey: true }),
          column("a  b", "text"),
        ]),
        table("spaced", [column("key", "integer", { primaryKey: true })]),
      ],
    });
    expect(texts(svg, "pele-label")).toEqual([" spaced ", "spaced"]);
    expect(texts(svg, "pele-er-name")).toEqual([" key ", "a  b", "key"]);
  });
});

describe("renderErDiagram の向き", () => {
  const size = (svg: string) => {
    const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
    return { width: Number(width), height: Number(height) };
  };

  it("horizontal のときはテーブルを横に並べ、ほかは縦に並べる", () => {
    const horizontal = size(renderErDiagram(schema, { horizontal: true }));
    const vertical = size(renderErDiagram(schema));
    expect(horizontal.width).toBeGreaterThan(horizontal.height);
    expect(vertical.height).toBeGreaterThan(vertical.width);
  });
});
