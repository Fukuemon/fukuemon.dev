// @vitest-environment jsdom
import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lowArticleWindowStore } from "../../layout/article-window";
import { EmbeddedFrameContext } from "../../layout/embedded-frame";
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

/** 画面の幅が 48rem 未満か、高さが 500px 未満か。change は、購読した関数を呼ぶ。 */
const screen = { narrow: false, short: false, listeners: new Set<() => void>() };

beforeEach(() => {
  screen.narrow = false;
  screen.short = false;
  screen.listeners.clear();
  lowArticleWindowStore.set(false);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("max-height") ? screen.short : screen.narrow;
    },
    addEventListener: (_: string, listener: () => void) => screen.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => screen.listeners.delete(listener),
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const mount = async (
  owner: object,
  read: () => Promise<SchemaResponse>,
  version = 0,
  inUse = false,
) => {
  await act(async () => {
    root.render(<ErDiagram inUse={inUse} owner={owner} read={read} version={version} />);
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

  const IN_USE = "DB を別のタブで使っているため、ER 図を読めません。";

  it("別のタブが DB を使っていて読めないときは、理由だけを出す", async () => {
    await mount({}, async () => ({ error: { message: "使えない" } }), 0, true);
    expect(container.textContent).toContain(IN_USE);
    expect(container.textContent).not.toContain("ER 図を読めませんでした");
  });

  it("別のタブが DB を使っていても、前に描けた図を残す", async () => {
    const owner = {};
    await mount(owner, async () => ({ schema: { tables: [table("users")] } }));
    await mount(owner, async () => ({ error: { message: "使えない" } }), 1, true);
    expect(container.textContent).toContain(IN_USE);
    expect(names()).toEqual(["users"]);
  });

  it("読み直しに失敗しても、前に描けた図を残す", async () => {
    const owner = {};
    await mount(owner, async () => ({ schema: { tables: [table("users")] } }));
    await mount(owner, async () => ({ error: { message: "DB が止まりました" } }), 1);
    expect(names()).toEqual(["users"]);
    expect(container.textContent).not.toContain("読めませんでした");
  });

  it("別のタブが DB を手放すと、version が同じでも読み直して描く", async () => {
    const read = vi
      .fn<() => Promise<SchemaResponse>>()
      .mockResolvedValueOnce({ error: { message: "使えない" } })
      .mockResolvedValue({ schema: { tables: [table("users")] } });
    const owner = {};
    await mount(owner, read, 0, true);
    await mount(owner, read, 0, false);
    await vi.waitFor(() => {
      expect(names()).toEqual(["users"]);
    });
    expect(container.textContent).not.toContain("読めません");
  });
});

describe("ErDiagram の向き", () => {
  const linked: DatabaseSchema = {
    tables: [
      {
        ...table("todos"),
        foreignKeys: [
          {
            name: "todos_id_fkey",
            columns: ["id"],
            references: { table: "users", oid: "users", columns: ["id"] },
          },
        ],
      },
      table("users"),
    ],
  };

  /** SVG が無いときは undefined にする。無いことを縦と数えないためである。 */
  const direction = () => {
    const viewBox = container.querySelector("svg")?.getAttribute("viewBox");
    if (!viewBox) return undefined;
    const [, , width = 0, height = 0] = viewBox.split(" ").map(Number);
    if (width > height) return "横";
    return height > width ? "縦" : undefined;
  };

  const render = async (embedded: boolean) => {
    const owner = {};
    const read = async () => ({ schema: linked });
    await act(async () => {
      root.render(
        <EmbeddedFrameContext value={embedded}>
          <ErDiagram owner={owner} read={read} version={0} />
        </EmbeddedFrameContext>,
      );
    });
    await vi.waitFor(() => {
      expect(container.querySelector("svg")).not.toBeNull();
    });
  };

  it.each([
    ["単独の画面の広い配置", false, {}, true],
    ["単独の画面の狭い幅", false, { narrow: true }, false],
    ["単独の画面の低い高さ", false, { short: true }, false],
    ["記事の枠の広い幅", true, {}, true],
    ["記事の枠の狭い幅", true, { narrow: true }, false],
    ["記事の枠の、枠だけが低いとき", true, { short: true }, true],
    ["記事の枠の、記事のウィンドウが低いとき", true, { lowWindow: true }, false],
    ["単独の画面は、記事のウィンドウの知らせを見ない", false, { lowWindow: true }, true],
  ])("%s", async (_, embedded, state, expected) => {
    const {
      narrow = false,
      short = false,
      lowWindow = false,
    }: Partial<Record<"narrow" | "short" | "lowWindow", boolean>> = state;
    screen.narrow = narrow;
    screen.short = short;
    lowArticleWindowStore.set(lowWindow);
    await render(embedded);
    expect(direction()).toBe(expected ? "横" : "縦");
  });

  it("幅が変わると、描き直す", async () => {
    await render(false);
    expect(direction()).toBe("横");
    await act(async () => {
      screen.narrow = true;
      for (const listener of screen.listeners) listener();
    });
    await vi.waitFor(() => {
      expect(direction()).toBe("縦");
    });
  });
});
