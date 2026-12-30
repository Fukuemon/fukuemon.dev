import type { DatabaseSchema, SchemaColumn, SchemaTable } from "@fukuemon/sql-runtime";
import { parse, register, render } from "pele/core";
import er from "pele/diagrams/er";

register(er);

/** 記事の図と同じく、Pele が箱の幅を測る Arial と同じ字幅の書体にする（apps/web/adr/mermaid-with-pele.md）。 */
const FONT = "Arial, Helvetica, sans-serif";

const keyText = (column: SchemaColumn) => {
  const keys = [column.primaryKey && "PK", column.foreignKey && "FK"].filter(Boolean);
  return keys.length > 0 ? ` ${keys.join(", ")}` : "";
};

/** i 番目のテーブルの箱の行。列は、j 番目を `x c<j>` と書く。 */
const entityRows = (table: SchemaTable, i: number) =>
  table.columns.length === 0
    ? [`  t${i}`]
    : [`  t${i} {`, ...table.columns.map((column, j) => `    x c${j}${keyText(column)}`), "  }"];

/**
 * 外部キーの制約ごとの線。参照先と参照元のテーブルの番号と、外部キーの列の名前を持つ。
 * 参照先は名前でなく OID で引く。別のスキーマにある同じ名前のテーブルへの外部キーを、見えるテーブルへの線にしないためである。
 */
const foreignKeyLines = (schema: DatabaseSchema) => {
  const index = new Map(schema.tables.map((table, i) => [table.oid, i]));
  return schema.tables.flatMap((table, child) =>
    table.foreignKeys.flatMap((foreignKey) => {
      const parent = index.get(foreignKey.references.oid);
      return parent === undefined ? [] : [{ parent, child, label: foreignKey.columns.join(", ") }];
    }),
  );
};

/**
 * Mermaid の erDiagram の文を、仮の名前で書く。テーブルは t0、列は c0、線は r0 のように番号で書く。
 * 型の `character varying(20)` のような空白と、名前の記号は erDiagram の文に書けないため、仮の名前で parse してから、モデルの文字を本物に替える。
 * labels は、線の番号の順に並べた、外部キーの列の名前である。
 */
function placeholderSource(
  schema: DatabaseSchema,
  horizontal: boolean,
): { source: string; labels: string[] } {
  const lines = foreignKeyLines(schema);
  const rows = [
    "erDiagram",
    ...(horizontal ? ["  direction LR"] : []),
    ...schema.tables.flatMap(entityRows),
    ...lines.map(({ parent, child }, k) => `  t${parent} ||--o{ t${child} : r${k}`),
  ];
  return { source: rows.join("\n"), labels: lines.map(({ label }) => label) };
}

const shapeError = () => new Error("Pele の ER 図のモデルの形が、想定と違います");

/**
 * Pele は名前の `**` や `<b>` を装飾として読むので、文字と数字のほかを数値の文字参照にして、名前を文字のまま描かせる。前後の空白も消えないよう、空白も文字参照にする。
 */
const literal = (text: string) =>
  text.replace(/[^\p{L}\p{N}]/gu, (char) => `&#${char.codePointAt(0)};`);

/**
 * DB のスキーマを、テーブルごとの箱と、外部キーの制約ごとの線の ER 図の SVG にする。horizontal のときはテーブルを横に、ほかは縦に並べる。線は参照先を 1、参照元を多にし、外部キーの列の名前を添える。参照先が見えるテーブルに無い（別のスキーマにある）外部キーは、線を描かない。
 * 色は Pele の CSS 変数で決まり、`@fukuemon/ui/pele.css` がトークンへ対応させる。描けないとき（出力の大きさの上限など）は例外を投げる。
 * Pele の parse が返すモデルの形が仮の名前の文と合わないとき（Pele を上げて形が変わったとき）も、例外を投げる。
 */
export function renderErDiagram(
  schema: DatabaseSchema,
  { horizontal = false }: { horizontal?: boolean } = {},
): string {
  const { source, labels } = placeholderSource(schema, horizontal);
  const model = parse(source);
  if (model.type !== "er") throw shapeError();
  for (const [i, table] of schema.tables.entries()) {
    const entity = model.entities.get(`t${i}`);
    if (entity?.attributes.length !== table.columns.length) throw shapeError();
    entity.label = literal(table.name);
    for (const [j, attribute] of entity.attributes.entries()) {
      const column = table.columns[j];
      if (attribute.name !== `c${j}` || !column) throw shapeError();
      attribute.name = literal(column.name);
      attribute.type = literal(column.type);
    }
  }
  // constraint: 書き換えた線の文字が後の仮の名前と同じになっても選び直さないよう、書き換える前に仮の名前から線を引く
  const relationships = new Map(
    model.relationships.map((relationship) => [relationship.roleA, relationship]),
  );
  for (const [k, label] of labels.entries()) {
    const relationship = relationships.get(`r${k}`);
    if (!relationship) throw shapeError();
    relationship.roleA = literal(label);
  }
  return render(model, { fontFamily: FONT, images: false }).svg;
}
