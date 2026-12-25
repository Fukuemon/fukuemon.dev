import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  fakeLogTerminal,
  fakeRuntime,
  fakeRuntimeFiles,
} from "../features/node-workspace/fake-session.adapter";
import { createStore } from "../shared/store/store";
import {
  nodeSession,
  noisyNodeSession,
  noisySqlSession,
  renderNode,
  renderSql,
} from "./notices-harness";

afterEach(cleanup);

it("触る端末では、状態のバッジの中心から上下左右に 21px の点がバッジに当たる", async () => {
  await page.viewport(390, 844);
  await renderNode({ session: noisyNodeSession(), narrow: true });
  const badges = screen.getAllByTestId(/^playground-code-badge-/);
  expect(matchMedia("(pointer: coarse)").matches).toBe(true);
  for (const badge of badges) {
    const { left, top, width, height } = badge.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    const points = [
      [x - 21, y],
      [x + 21, y],
      [x, y - 21],
      [x, y + 21],
    ] as const;
    expect(
      points.map(([px, py]) => badge.contains(document.elementFromPoint(px, py))),
    ).toStrictEqual([true, true, true, true]);
    expect(height).toBe(32);
  }
});

it("触る端末のドロワーで、ファイル操作の失敗のバッジは、木の操作のボタンに重ならない", async () => {
  await page.viewport(390, 844);
  const files = fakeRuntimeFiles({ write: () => Promise.reject(new Error("書き込めません")) });
  const runtime = fakeRuntime({ files });
  await renderNode({
    session: nodeSession({
      runtime: createStore(
        Promise.resolve({ kind: "running" as const, runtime, log: fakeLogTerminal() }),
      ),
    }),
    narrow: true,
  });
  fireEvent.click(await screen.findByTestId("playground-code-file-picker"));
  const create = await screen.findByRole("button", { name: "新しいファイル" });
  fireEvent.click(create);
  const input = screen.getByRole("textbox", { name: /ファイル/ });
  fireEvent.change(input, { target: { value: "a.txt" } });
  fireEvent.keyDown(input, { key: "Enter" });
  const badge = await screen.findByTestId("playground-code-badge-file-failed");
  const [a, b] = [badge.getBoundingClientRect(), create.getBoundingClientRect()];
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  expect(width * height).toBe(0);
  expect(a.height).toBe(32);
});

it("触る端末の SQL 埋め込みで、Toast は閉じた状態バッジに重ならない", async () => {
  await page.viewport(640, 560);
  await renderSql({
    session: noisySqlSession({ reset: () => Promise.reject(new Error("reset")) }),
    embedded: true,
  });
  fireEvent.click(await screen.findByTestId("playground-code-reset"));
  fireEvent.click(screen.getByTestId("playground-code-reset-dialog-submit"));
  const toast = await screen.findByTestId("playground-code-toast");
  const visibleBadges = screen
    .getAllByTestId(/^playground-code-badge-/)
    .filter((element) => element.getBoundingClientRect().width > 0);
  expect(visibleBadges.length).toBeGreaterThan(0);
  const tr = toast.getBoundingClientRect();
  for (const badge of visibleBadges) {
    const br = badge.getBoundingClientRect();
    const w = Math.max(0, Math.min(tr.right, br.right) - Math.max(tr.left, br.left));
    const h = Math.max(0, Math.min(tr.bottom, br.bottom) - Math.max(tr.top, br.top));
    expect(w * h).toBe(0);
  }
});

it("触る端末の 320px でも、Node のヘッダはバッジ 1 つとまとめたバッジで 44px のまま折り返さない", async () => {
  await page.viewport(320, 700);
  await renderNode({
    session: nodeSession({ versionChanged: createStore(true) }),
    narrow: true,
  });
  const header = document.querySelector("header");
  expect(Math.round(header?.getBoundingClientRect().height ?? 0)).toBe(44);
  cleanup();

  await renderNode({
    session: noisyNodeSession(),
    narrow: true,
  });
  const noisyHeader = document.querySelector("header");
  expect(Math.round(noisyHeader?.getBoundingClientRect().height ?? 0)).toBe(44);
});
