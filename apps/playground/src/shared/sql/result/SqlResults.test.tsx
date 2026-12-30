import { ToastProvider } from "@fukuemon/ui";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { ShownResult } from "../useSqlRun";
import { SqlResults } from "./SqlResults";

const shown: ShownResult = { id: 1, response: { results: [], ms: 1 } };

const render = (props: { progress?: string; stopped?: string; shown?: ShownResult } = {}) =>
  renderToStaticMarkup(
    <ToastProvider>
      <SqlResults
        dense={false}
        runLabel="実行"
        progress={props.progress}
        stopped={props.stopped}
        shown={props.shown}
      />
    </ToastProvider>,
  );

describe("SqlResults の実行する前の案内", () => {
  it("実行していないときは、ボタンの名前を入れた 2 行を出す", () => {
    const html = render();
    expect(html).toContain("<p>まだ実行していません</p>");
    expect(html).toContain("<p>「実行」を押すと、ここに結果が出ます。</p>");
  });

  it.each([
    ["DB を読み込んでいるとき", { progress: "DB を読み込んでいます" }, "DB を読み込んでいます"],
    ["DB が止まったとき", { stopped: "開き直してください" }, "開き直してください"],
    ["実行した後", { shown }, "実行しました"],
  ])("%sは、案内を出さない", (_, props, text) => {
    const html = render(props);
    expect(html).toContain(text);
    expect(html).not.toContain("まだ実行していません");
    expect(html).not.toContain("ここに結果が出ます");
  });
});
