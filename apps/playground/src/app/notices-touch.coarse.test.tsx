import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import { noisyNodeSession, renderNode } from "./notices-harness";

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
