import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  fakeRuntime,
  fakeRuntimeFiles,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

/** 要素の中心から上下と左右へ 1px ずつ調べて、その要素に当たる点が続く長さが 44px 以上か。 */
const hasTouchSize = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  const [x, y] = [left + width / 2, top + height / 2];
  const reach = (dx: number, dy: number) => {
    let step = 0;
    while (
      step < 100 &&
      element.contains(document.elementFromPoint(x + dx * (step + 1), y + dy * (step + 1)))
    ) {
      step += 1;
    }
    return step;
  };
  return reach(-1, 0) + reach(1, 0) + 1 >= 44 && reach(0, -1) + reach(0, 1) + 1 >= 44;
};

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

/** 開いたファイルが最初の中身と違い、「差分」が出るセッション。 */
const editedSession = () => {
  const files = fakeRuntimeFiles({
    tree: createStore([{ path: "index.js", kind: "file" as const }]),
    read: async () => "// edited\n",
  });
  return nodeSession({
    runtime: createStore(
      Promise.resolve({
        kind: "running" as const,
        runtime: fakeRuntime({ files }),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    ),
  });
};

const SIZES = [
  [320, 700],
  [390, 844],
  [844, 390],
  [1280, 800],
] as const;

describe("触る端末の上の帯とエディタのタブの帯", () => {
  it.each(SIZES)(
    "%d×%d で、戻る、教材名、実行、「…」は 44px 以上を押せる",
    async (width, height) => {
      await page.viewport(width, height);
      await renderNode({ session: nodeSession() });
      await screen.findByTestId("playground-code-save");

      expect(
        Object.fromEntries(
          ["header-list", "project-name", "run", "menu"].map((id) => [id, hasTouchSize(byId(id))]),
        ),
      ).toStrictEqual({ "header-list": true, "project-name": true, run: true, menu: true });
    },
  );

  it.each(SIZES)("%d×%d で、「実行」と「…」の押せる範囲は重ならない", async (width, height) => {
    await page.viewport(width, height);
    await renderNode({ session: nodeSession() });
    await screen.findByTestId("playground-code-save");
    await document.fonts.ready;
    const run = byId("run").getBoundingClientRect();
    const menu = byId("menu").getBoundingClientRect();
    const y = run.top + run.height / 2;
    const hits = (element: Element, x: number) => element.contains(document.elementFromPoint(x, y));
    let runRight = run.right - 1;
    while (runRight < menu.right && hits(byId("run"), runRight + 1)) runRight += 1;
    let menuLeft = menu.left + 1;
    while (menuLeft > run.left && hits(byId("menu"), menuLeft - 1)) menuLeft -= 1;

    expect(menuLeft - runRight).toBeGreaterThan(0);
  });

  it.each(SIZES.filter(([width]) => width < 1280))(
    "%d×%d で、DB を使う教材の下のタブの 5 つのボタンは 44px 以上を押せる",
    async (width, height) => {
      await page.viewport(width, height);
      await renderNode({ session: nodeSession({ database: fakeWorkerSqlDatabase() }), sql: true });
      const list = await screen.findByTestId("playground-code-mobile-tabs");
      await document.fonts.ready;

      expect(within(list).getAllByRole("tab").map(hasTouchSize)).toStrictEqual([
        true,
        true,
        true,
        true,
        true,
      ]);
    },
  );

  it.each(SIZES)(
    "%d×%d で、「保存」「差分」「?」は重ならずに 44px 以上を押せる",
    async (width, height) => {
      await page.viewport(width, height);
      await renderNode({ session: editedSession() });
      await waitFor(() => byId("diff"));
      await document.fonts.ready;

      const help = screen.getByRole("button", { name: "エディタの操作のヘルプ" });
      expect({
        save: hasTouchSize(byId("save")),
        diff: hasTouchSize(byId("diff")),
        help: hasTouchSize(help),
      }).toStrictEqual({ save: true, diff: true, help: true });
    },
  );
});
