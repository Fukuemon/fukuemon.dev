// @vitest-environment jsdom
import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ErDiagram } from "./ErDiagram";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const table = (name: string) => ({
  name,
  identifier: name,
  oid: name,
  columns: [{ name: "id", type: "integer", notNull: true, primaryKey: true, foreignKey: false }],
  foreignKeys: [],
});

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

const mount = async (owner: object, read: () => Promise<SchemaResponse>, version = 0) => {
  await act(async () => {
    root.render(<ErDiagram owner={owner} read={read} version={version} />);
  });
  await vi.waitFor(() => {
    expect(container.textContent).not.toContain("読み込んでいます");
  });
};

const names = () =>
  [...container.querySelectorAll("svg .pele-label")].map((label) => label.textContent);

describe("ErDiagram", () => {
  it("読んだスキーマのテーブルを、Pele の SVG で描く", async () => {
    const schema: DatabaseSchema = { tables: [table("users")] };
    await mount({}, async () => ({ schema }));
    expect(container.querySelector("svg.pele")).not.toBeNull();
    expect(names()).toEqual(["users"]);
  });

  it("version が変わると読み直し、新しいテーブルを描く", async () => {
    const owner = {};
    const read = vi
      .fn<() => Promise<SchemaResponse>>()
      .mockResolvedValueOnce({ schema: { tables: [table("users")] } })
      .mockResolvedValueOnce({ schema: { tables: [table("todos"), table("users")] } })
      .mockResolvedValueOnce({ schema: { tables: [] } });
    await mount(owner, read);
    expect(names()).toEqual(["users"]);
    await mount(owner, read, 1);
    await vi.waitFor(() => {
      expect(names()).toEqual(["todos", "users"]);
    });
    await mount(owner, read, 2);
    expect(container.textContent).toContain("テーブルがありません");
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("テーブルが無いときは、図を描かずに「テーブルがありません」を出す", async () => {
    await mount({}, async () => ({ schema: { tables: [] } }));
    expect(container.textContent).toContain("テーブルがありません");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("読めず、前の図も無いときは「ER 図を読めませんでした」を出す", async () => {
    await mount({}, async () => ({ error: { message: "DB が止まりました" } }));
    expect(container.textContent).toContain("ER 図を読めませんでした");
  });

  it("読み直しに失敗しても、前に描けた図を残す", async () => {
    const owner = {};
    await mount(owner, async () => ({ schema: { tables: [table("users")] } }));
    await mount(owner, async () => ({ error: { message: "DB が止まりました" } }), 1);
    expect(names()).toEqual(["users"]);
    expect(container.textContent).not.toContain("読めませんでした");
  });
});
