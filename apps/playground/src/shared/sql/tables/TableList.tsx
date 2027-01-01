import type { SchemaResponse, SchemaTable } from "@fukuemon/sql-runtime";
import { Loading } from "@fukuemon/ui";
import { useId } from "react";

import { useSchema } from "./tables";
import styles from "./TableList.module.css";

const KEY_SURFACE = { PK: styles["keyPk"], FK: styles["keyFk"] } as const;

/** 列の主キーと外部キーの印。色の面に加えて、文字の PK と FK で意味を伝える（STATE-NOT-COLOR-ONLY）。 */
function KeyMark({ kind }: { kind: keyof typeof KEY_SURFACE }) {
  return <span className={`${styles["key"]} ${KEY_SURFACE[kind]}`}>{kind}</span>;
}

/**
 * プロジェクトの DB のテーブルの一覧。テーブルごとに開閉の矢印、名前、列の数を出し、開いたテーブルの列の名前、型、PK と FK の印、NOT NULL を、3 つの欄に揃えて出す。
 * 主キーでも外部キーでもある列には、PK と FK を両方出す。開いたテーブルは名前で覚え、読み直しても開いたままにする。
 */
export function TableList({
  read,
  version,
  onPick,
  owner,
  heading = false,
  open,
  onToggle,
  inUse = false,
  paused = false,
}: {
  /** スキーマを読む。一覧を出している間、version が変わるたびに呼ぶ。 */
  read: () => Promise<SchemaResponse>;
  /** SQL を実行するか、DB を初期の状態に戻すたびに増える数。 */
  version: number;
  /** 読んだ一覧を覚える単位。一覧を閉じても、前に読めた一覧を残すのに使う。 */
  owner: object;
  /** テーブルの名前を押したときに呼ぶ。 */
  onPick: (table: SchemaTable) => void;
  /** 一覧の上に「テーブル」の見出しを出す。広い配置で、左の列に置くときに使う。 */
  heading?: boolean;
  /** 列を開いたテーブルの名前。一覧を出し直しても開いたままにするため、呼ぶ側が持つ。 */
  open: ReadonlySet<string>;
  onToggle: (name: string) => void;
  /** 別のタブが DB を使っている間は true にする。その理由を出し、前に読めた一覧は残す。 */
  inUse?: boolean | undefined;
  /** DB を戻すか起動し直す間は true にする。使えるようになったことによる読み直しを、終わってから行う。 */
  paused?: boolean | undefined;
}) {
  const state = useSchema(read, version, owner, inUse, paused);

  const hintId = useId();

  return (
    <section
      aria-label="テーブルの一覧"
      className={styles["root"]}
      data-element="テーブルの一覧"
      data-testid="playground-code-tables"
    >
      <span data-sr-only id={hintId}>
        押すと、このテーブルを参照する SQL を入力欄に追加します
      </span>
      {heading && <h2 className={styles["heading"]}>テーブル</h2>}
      {state.kind === "loading" && <Loading density="compact" label="テーブルを読み込んでいます" />}
      {inUse && state.kind !== "loading" && (
        <p className={styles["muted"]}>DB を別のタブで使っているため、テーブルを読めません。</p>
      )}
      {!inUse && state.kind === "failed" && (
        <p className={styles["muted"]}>テーブルを読めませんでした</p>
      )}
      {state.kind === "loaded" && state.schema.tables.length === 0 && (
        <p className={styles["muted"]}>テーブルがありません</p>
      )}
      {state.kind === "loaded" && state.schema.tables.length > 0 && (
        <ul className={styles["tables"]}>
          {state.schema.tables.map((table) => {
            const isOpen = open.has(table.name);
            return (
              <li key={table.name}>
                <div className={styles["head"]}>
                  <button
                    aria-expanded={isOpen}
                    aria-label={`${table.name} の列を開く`}
                    className={styles["toggle"]}
                    data-element="テーブルの列の開閉ボタン"
                    data-focus-ring="outer"
                    data-kind="操作"
                    data-repeat="playground-code-table-toggle-{name}"
                    data-testid={`playground-code-table-toggle-${table.name}`}
                    onClick={() => onToggle(table.name)}
                    type="button"
                  >
                    {isOpen ? "▼" : "▶"}
                  </button>
                  <button
                    className={styles["name"]}
                    data-element="テーブルの名前ボタン"
                    data-focus-ring="outer"
                    data-kind="操作"
                    data-repeat="playground-code-table-name-{name}"
                    data-testid={`playground-code-table-name-${table.name}`}
                    onClick={() => onPick(table)}
                    aria-describedby={hintId}
                    type="button"
                  >
                    {table.name}
                  </button>
                  <span className={styles["count"]}>{table.columns.length} 列</span>
                </div>
                {isOpen && (
                  <ul aria-label={`${table.name} の列`} className={styles["columns"]}>
                    {table.columns.map((column) => (
                      <li className={styles["column"]} key={column.name}>
                        <span className={styles["columnName"]}>{column.name}</span>
                        <span className={styles["type"]}>{column.type}</span>
                        <span className={styles["marks"]}>
                          {column.primaryKey && <KeyMark kind="PK" />}
                          {column.foreignKey && <KeyMark kind="FK" />}
                          {column.notNull && <span className={styles["notNull"]}>NOT NULL</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
