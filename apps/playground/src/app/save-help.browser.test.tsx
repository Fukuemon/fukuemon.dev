import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { nodeSession, noisySqlSession, renderNode, renderSql } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const SCREENS = [
  ["Node", () => renderNode({ session: nodeSession() })],
  ["SQL", () => renderSql({ session: noisySqlSession(), embedded: false })],
] as const;

const openHelp = async () => {
  fireEvent.click(await screen.findByTestId("playground-code-menu"));
  fireEvent.click(byId("menu-help"));
  return byId("help-text").getBoundingClientRect();
};

describe("保存の状態の説明", () => {
  it.each(SCREENS)("%s の画面の幅 320 では、画面の左右の内に収める", async (_, open) => {
    await page.viewport(320, 700);
    await open();
    const { left, right, width } = await openHelp();
    expect({ left: left >= 0, right: right <= 320, width }).toStrictEqual({
      left: true,
      right: true,
      width: 288,
    });
  });

  it.each(SCREENS)("%s の画面の幅 280 では、幅を縮めて収める", async (_, open) => {
    await page.viewport(280, 700);
    await open();
    const { left, right } = await openHelp();
    expect({ left: left >= 0, right: right <= 280 }).toStrictEqual({ left: true, right: true });
  });

  it.each(SCREENS)("%s の画面の幅 1280 では、右端を「…」にそろえる", async (_, open) => {
    await page.viewport(1280, 800);
    await open();
    const { right } = await openHelp();

    expect(right).toBe(byId("menu").getBoundingClientRect().right);
  });
});
