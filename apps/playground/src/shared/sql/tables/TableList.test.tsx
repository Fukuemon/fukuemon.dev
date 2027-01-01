// @vitest-environment jsdom
import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TableList } from "./TableList";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const schema: DatabaseSchema = {
  tables: [{ name: "todos", identifier: "todos", oid: "1", columns: [], foreignKeys: [] }],
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = async (
  owner: object,
  read: () => Promise<SchemaResponse>,
  inUse = false,
  version = 0,
) => {
  await act(async () => {
    root.render(
      <TableList
        onPick={() => undefined}
        onToggle={() => undefined}
        open={new Set()}
        owner={owner}
        read={read}
        version={version}
        inUse={inUse}
      />,
    );
  });
};

describe("TableList", () => {
  const IN_USE = "DB を別のタブで使っているため、テーブルを読めません。";
  const refused = async (): Promise<SchemaResponse> => ({ error: { message: "使えない" } });

  it("別のタブが DB を使っていて読めないときは、理由だけを出す", async () => {
    await mount({}, refused, true);
    expect(container.textContent).toContain(IN_USE);
    expect(container.textContent).not.toContain("テーブルを読めませんでした");
  });

  it("別のタブが DB を使っていても、前に読めた一覧は残す", async () => {
    const owner = {};
    await mount(owner, async () => ({ schema }));
    await mount(owner, refused, true);
    expect(container.textContent).toContain(IN_USE);
    expect(container.textContent).toContain("todos");
  });

  it("一覧を閉じて同じ DB で出し直し、読むのに失敗したときは、前に読めた一覧を出す", async () => {
    const owner = {};
    await mount(owner, async () => ({ schema }));
    expect(container.textContent).toContain("todos");

    act(() => root.render(null));
    expect(container.textContent).not.toContain("todos");

    await mount(owner, async () => ({ error: { message: "DB が止まりました" } }));
    expect(container.textContent).toContain("todos");
    expect(container.textContent).not.toContain("テーブルを読めませんでした");
  });

  it("テーブルの名前の右に列の数を出し、開いたテーブルの列ごとに、名前、型、印の 3 つの欄を出す", async () => {
    const orders: DatabaseSchema = {
      tables: [
        {
          name: "orders",
          identifier: "orders",
          oid: "2",
          columns: [
            { name: "id", type: "integer", notNull: true, primaryKey: true, foreignKey: false },
            { name: "user_id", type: "integer", notNull: true, primaryKey: true, foreignKey: true },
            { name: "note", type: "text", notNull: false, primaryKey: false, foreignKey: false },
          ],
          foreignKeys: [],
        },
      ],
    };
    await act(async () => {
      root.render(
        <TableList
          onPick={() => undefined}
          onToggle={() => undefined}
          open={new Set(["orders"])}
          owner={{}}
          read={async () => ({ schema: orders })}
          version={0}
        />,
      );
    });
    expect(container.querySelector("li > div")?.textContent).toBe("▼orders3 列");
    const rows = [...container.querySelectorAll('ul[aria-label="orders の列"] > li')];
    expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toStrictEqual([
      ["id", "integer", "PKNOT NULL"],
      ["user_id", "integer", "PKFKNOT NULL"],
      ["note", "text", ""],
    ]);
  });

  it("前に読めた一覧が無い DB で読むのに失敗したときは、読めなかったことを出す", async () => {
    await mount({}, async () => ({ error: { message: "DB が止まりました" } }));
    expect(container.textContent).toContain("テーブルを読めませんでした");
  });

  const refusedThenWaiting = () => {
    const answer: { send: (response: SchemaResponse) => void } = { send: () => undefined };
    const read = vi
      .fn<() => Promise<SchemaResponse>>()
      .mockImplementationOnce(refused)
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            answer.send = resolve;
          }),
      );
    return { answer, read };
  };

  it("別のタブが DB を手放すと読み直し、読む間は失敗の文でなく読み込みを出す", async () => {
    const { answer, read } = refusedThenWaiting();
    const owner = {};
    await mount(owner, read, true);
    await mount(owner, read, false);
    expect(container.textContent).toContain("テーブルを読み込んでいます");
    expect(container.textContent).not.toContain("テーブルを読めませんでした");
    await act(async () => answer.send({ schema }));
    expect(container.textContent).toContain("todos");
  });

  it("戻しの途中の読み直しが失敗しても、戻した後の読み直しの間は読み込みを出す", async () => {
    const read = vi
      .fn<() => Promise<SchemaResponse>>()
      .mockImplementationOnce(refused)
      .mockImplementationOnce(refused)
      .mockImplementation(() => new Promise(() => undefined));
    const owner = {};
    await mount(owner, read, true);
    await mount(owner, read, false);
    await mount(owner, read, false, 1);
    expect(container.textContent).toContain("テーブルを読み込んでいます");
    expect(container.textContent).not.toContain("テーブルを読めませんでした");
  });

  it("使えない間に覚えた失敗は、使えるようになってから出し直した一覧に出さない", async () => {
    const { read } = refusedThenWaiting();
    const owner = {};
    await mount(owner, read, true);
    act(() => root.render(null));
    await mount(owner, read, false);
    expect(container.textContent).toContain("テーブルを読み込んでいます");
    expect(container.textContent).not.toContain("テーブルを読めませんでした");
  });

  it("別のタブが DB を使い始めただけでは、読み直さない", async () => {
    const read = vi.fn(async (): Promise<SchemaResponse> => ({ schema }));
    const owner = {};
    await mount(owner, read, false);
    await mount(owner, read, true);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
