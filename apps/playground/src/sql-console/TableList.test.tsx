// @vitest-environment jsdom
import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TableList } from "./TableList";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const schema: DatabaseSchema = {
  tables: [{ name: "todos", identifier: "todos", columns: [], foreignKeys: [] }],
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

const mount = async (owner: object, read: () => Promise<SchemaResponse>) => {
  await act(async () => {
    root.render(
      <TableList
        onPick={() => undefined}
        onToggle={() => undefined}
        open={new Set()}
        owner={owner}
        read={read}
        version={0}
      />,
    );
  });
};

describe("TableList", () => {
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

  it("前に読めた一覧が無い DB で読むのに失敗したときは、読めなかったことを出す", async () => {
    await mount({}, async () => ({ error: { message: "DB が止まりました" } }));
    expect(container.textContent).toContain("テーブルを読めませんでした");
  });
});
