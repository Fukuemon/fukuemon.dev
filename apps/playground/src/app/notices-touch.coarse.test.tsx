import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { createStore } from "../shared/store/store";
import {
  nodeSession,
  noisyNodeSession,
  noisySqlSession,
  renderNode,
  renderSql,
} from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const overlap = (a: Element, b: Element) => {
  const [first, second] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
  const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  return Math.max(0, width) * Math.max(0, height);
};

describe("触る端末の件数のボタン", () => {
  it.each([
    [390, 844, false],
    [320, 700, false],
  ])(
    "%d×%d（埋め込み %s）で、見た目は 24px のまま、中心から上下左右の 21px がボタンに当たる",
    async (w, h, embedded) => {
      await page.viewport(w, h);
      await renderNode({ session: noisyNodeSession(), embedded, narrow: w < 768 });
      const button = await screen.findByTestId("playground-code-notice-count");
      expect(matchMedia("(pointer: coarse)").matches).toBe(true);
      const { left, right, top, width, height } = button.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + height / 2];
      const points = [
        [x - 21, y],
        [x + 21, y],
        [x, y - 21],
        [x, y + 21],
      ] as const;
      expect({
        height: Math.round(height),
        rightInView: right <= w,
        hits: points.map(([px, py]) => button.contains(document.elementFromPoint(px, py))),
      }).toStrictEqual({ height: 24, rightInView: true, hits: [true, true, true, true] });
    },
  );

  it("SQL の埋め込みで、Toast は件数のボタンに重ならない", async () => {
    await page.viewport(640, 560);
    await renderSql({
      session: noisySqlSession({ reset: () => Promise.reject(new Error("reset")) }),
      embedded: true,
    });
    fireEvent.click(await screen.findByTestId("playground-code-reset"));
    fireEvent.click(byId("reset-dialog-submit"));
    const toast = await screen.findByTestId("playground-code-toast");
    expect(overlap(toast, byId("notice-count"))).toBe(0);
  });
});

it("触る端末の 320px でも、続く通知が出た Node のヘッダは 44px で折り返さない", async () => {
  await page.viewport(320, 700);
  await renderNode({ session: nodeSession(), narrow: true });
  const height = () =>
    Math.round(document.querySelector("header")?.getBoundingClientRect().height ?? 0);
  expect(height()).toBe(44);
  cleanup();

  await renderNode({ session: noisyNodeSession(), narrow: true });
  expect(height()).toBe(44);
});

it("触る端末の狭い SQL 結果タブで、DB が停止しても見出しの帯の高さは 44px のまま", async () => {
  await page.viewport(390, 844);
  const status = createStore<DatabaseStatus>({ kind: "ready" });
  await renderSql({
    session: noisySqlSession({ status, shown: createStore(undefined) }),
    embedded: true,
  });
  fireEvent.click(screen.getByRole("tab", { name: "結果" }));
  const header = document.querySelector("[data-sql-result-header]");
  const height = () => Math.round(header?.getBoundingClientRect().height ?? 0);
  expect(height()).toBe(44);
  act(() => status.set({ kind: "stopped", reason: "Web Worker が異常終了しました" }));
  expect(byId("sql-result").textContent).toContain("DB が停止しました");
  expect(height()).toBe(44);
});

it.each([
  [390, 844],
  [844, 360],
])("触る端末の %d×%d で、install の前の注意の Toast は補助のキーに重ならない", async (w, h) => {
  await page.viewport(w, h);
  const shown = createStore(false);
  await renderNode({
    session: nodeSession({ installWarning: { shown, read: () => {} } }),
    narrow: true,
  });
  fireEvent.click(await screen.findByRole("tab", { name: "ターミナル" }));
  await screen.findByTestId("playground-code-terminal-keys");
  act(() => shown.set(true));
  await screen.findByTestId("playground-code-install-warning");
  const toast = byId("toast");
  const { top, bottom } = toast.getBoundingClientRect();
  expect({
    overlap: overlap(toast, byId("terminal-keys")),
    inView: top >= 0 && bottom <= h,
  }).toStrictEqual({ overlap: 0, inView: true });
});
