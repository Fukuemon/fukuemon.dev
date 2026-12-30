import { ToastProvider } from "@fukuemon/ui";
import type { DatabaseStatus, Store } from "@fukuemon/sql-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SqlConsole } from "./SqlConsole";

const status: Store<DatabaseStatus> = {
  subscribe: () => () => undefined,
  getSnapshot: () => ({ kind: "ready" }),
};

const render = (shown?: Parameters<typeof SqlConsole>[0]["shown"]) =>
  renderToStaticMarkup(
    <ToastProvider>
      <SqlConsole
        fileName="query.sql"
        onChange={() => undefined}
        onRun={async () => ({ results: [], ms: 0 })}
        running={false}
        status={status}
        value="select 1"
        {...(shown && { shown })}
      />
    </ToastProvider>,
  );

describe("SqlConsole", () => {
  it("呼ぶ側が持つ結果を渡すと、作り直した直後から、その結果の表を出す", () => {
    const html = render({
      value: {
        id: 1,
        response: {
          results: [
            {
              fields: ["answer"],
              fieldTypes: [23],
              rows: [[42]],
              affectedRows: 1,
              totalRows: 1,
              truncated: false,
            },
          ],
          ms: 1,
        },
      },
    });
    expect(html).toContain("answer");
    expect(html).toContain("42");
  });

  it("ほかのペインと並べない配置でも、結果の表を compact の密度の格子にし、行の番号を出す", () => {
    const html = render({
      value: {
        id: 1,
        response: {
          results: [
            {
              fields: ["answer"],
              fieldTypes: [23],
              rows: [[42], [43]],
              affectedRows: 2,
              totalRows: 2,
              truncated: false,
            },
          ],
          ms: 1,
        },
      },
    });
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    expect(table).toContain("_tableCompact_");
    expect(table).toContain("_tableGrid_");
    expect(table).toContain("行の番号");
    expect(table).toMatch(/<th [^>]*scope="row"[^>]*><span class="_mono_[^"]*">2<\/span><\/th>/);
  });

  it("結果を渡さず、まだ実行していないときは、結果の表を出さず、そのことを出す", () => {
    const html = render();
    expect(html).not.toContain("<table");
    expect(html).toContain("まだ実行していません");
    expect(html).toContain("「SQL を実行」を押すと、ここに結果が出ます。");
  });

  it("行を省略した結果は、見出しに表示した行数と全体の行数を出す", () => {
    const html = render({
      value: {
        id: 1,
        response: {
          results: [
            {
              fields: ["answer"],
              fieldTypes: [23],
              rows: Array.from({ length: 100_000 }, (_, row) => [row]),
              affectedRows: 0,
              totalRows: 200_000,
              truncated: true,
            },
          ],
          ms: 8.4,
        },
      },
    });
    expect(html).toContain("8.4 ms で実行しました");
    expect(html).toContain("先頭の 100,000 行を表示（全 200,000 行）");
  });
});
