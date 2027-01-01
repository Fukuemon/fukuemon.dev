import "../../../playground.css";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TableList } from "./TableList";

afterEach(cleanup);

describe("TableList の data-sr-only の基準", () => {
  it("説明の data-sr-only は、一覧の送る領域を基準にする", () => {
    render(
      <TableList
        onPick={() => undefined}
        onToggle={() => undefined}
        open={new Set()}
        owner={{}}
        read={async () => ({ schema: { tables: [] } })}
        version={0}
      />,
    );
    const hidden = screen.getByText("押すと、このテーブルを参照する SQL を入力欄に追加します");
    expect(hidden.offsetParent).toBe(screen.getByTestId("playground-code-tables"));
  });
});
