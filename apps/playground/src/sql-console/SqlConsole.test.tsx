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
    <SqlConsole
      fileName="query.sql"
      onChange={() => undefined}
      onRun={async () => ({ results: [], ms: 0 })}
      running={false}
      status={status}
      value="select 1"
      {...(shown && { shown })}
    />,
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

  it("結果を渡さず、まだ実行していないときは、結果の表を出さない", () => {
    expect(render()).not.toContain("answer");
  });
});
