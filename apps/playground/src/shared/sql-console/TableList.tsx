import type { SchemaResponse, SchemaTable } from "@fukuemon/sql-runtime";
import { Loading } from "@fukuemon/ui";
import { useId } from "react";

import { useSchema } from "./tables";

const KEY_SURFACE = { PK: "bg-primary-surface", FK: "bg-info-surface" } as const;

/** 列の主キーと外部キーの印。色の面に加えて、文字の PK と FK で意味を伝える（STATE-NOT-COLOR-ONLY）。 */
function KeyMark({ kind }: { kind: keyof typeof KEY_SURFACE }) {
  return (
    <span className={`px-1 text-compact leading-4 font-bold text-text ${KEY_SURFACE[kind]}`}>
      {kind}
    </span>
  );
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
}) {
  const state = useSchema(read, version, owner);

  const hintId = useId();

  return (
    <section
      aria-label="テーブルの一覧"
      className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto text-body-compact scroll-fade-pane"
      data-testid="playground-code-tables"
    >
      <span className="sr-only" id={hintId}>
        押すと、このテーブルの行を選ぶ SQL を入力欄に足します
      </span>
      {heading && (
        <h2 className="text-label-compact font-semibold text-text-secondary">テーブル</h2>
      )}
      {state.kind === "loading" && <Loading density="compact" label="テーブルを読み込んでいます" />}
      {state.kind === "failed" && <p className="text-text-secondary">テーブルを読めませんでした</p>}
      {state.kind === "loaded" && state.schema.tables.length === 0 && (
        <p className="text-text-secondary">テーブルがありません</p>
      )}
      {state.kind === "loaded" && state.schema.tables.length > 0 && (
        <ul className="flex flex-col">
          {state.schema.tables.map((table) => {
            const isOpen = open.has(table.name);
            return (
              <li key={table.name}>
                <div className="flex min-w-0 items-center">
                  <button
                    aria-expanded={isOpen}
                    aria-label={`${table.name} の列を開く`}
                    className="flex size-6 shrink-0 pointer-coarse:size-11 items-center justify-center text-compact text-text-secondary hover:text-text focus-visible:focus-ring"
                    data-testid={`playground-code-table-toggle-${table.name}`}
                    onClick={() => onToggle(table.name)}
                    type="button"
                  >
                    {isOpen ? "▼" : "▶"}
                  </button>
                  <button
                    className="min-h-6 min-w-0 truncate pointer-coarse:min-h-11 text-left font-semibold text-text hover:underline focus-visible:focus-ring"
                    data-testid={`playground-code-table-name-${table.name}`}
                    onClick={() => onPick(table)}
                    aria-describedby={hintId}
                    type="button"
                  >
                    {table.name}
                  </button>
                  <span className="ml-auto shrink-0 pl-2 text-compact text-text-secondary">
                    {table.columns.length} 列
                  </span>
                </div>
                {isOpen && (
                  <ul
                    aria-label={`${table.name} の列`}
                    className="grid grid-cols-[max-content_max-content_1fr] gap-x-1.5 overflow-x-auto pb-1 pl-7 pointer-coarse:pl-11"
                  >
                    {table.columns.map((column) => (
                      <li
                        className="col-span-3 grid min-h-5.5 grid-cols-subgrid items-center whitespace-nowrap"
                        key={column.name}
                      >
                        <span className="text-text">{column.name}</span>
                        <span className="font-mono text-compact text-text-secondary">
                          {column.type}
                        </span>
                        <span className="flex items-center gap-1">
                          {column.primaryKey && <KeyMark kind="PK" />}
                          {column.foreignKey && <KeyMark kind="FK" />}
                          {column.notNull && (
                            <span className="text-compact text-text-secondary">NOT NULL</span>
                          )}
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
