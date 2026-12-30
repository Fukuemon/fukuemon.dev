import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);

const openMenu = async () => {
  await page.viewport(1280, 500);
  // constraint: DB を書き換えていないと、確認を開かずに取り消せる知らせを出すので、書き換えた状態にする
  await renderNode({
    session: nodeSession({ hasSaved: createStore(true), databaseWritten: createStore(true) }),
  });
  fireEvent.click(await screen.findByTestId("playground-code-menu"));
  return screen.getByRole("menu");
};

/** 項目の上端から下端までが、「…」の見える範囲に入っているか。 */
const isShown = (menu: Element, item: Element) => {
  const [outer, inner] = [menu.getBoundingClientRect(), item.getBoundingClientRect()];
  return inner.top >= outer.top && inner.bottom <= outer.bottom;
};

it("矢印、Home、End で移った項目は、見える位置まで送られる", async () => {
  const menu = await openMenu();
  const items = [...menu.querySelectorAll("[role^=menuitem]")];
  const shown: boolean[] = [];
  const focused: (Element | null)[] = [];

  for (const key of ["{End}", "{Home}", "{ArrowUp}", "{ArrowDown}"]) {
    await userEvent.keyboard(key);
    shown.push(isShown(menu, document.activeElement ?? menu));
    focused.push(document.activeElement);
  }

  const [first, last] = [items[0], items.at(-1)];
  expect(focused).toStrictEqual([last, first, last, first]);
  expect(shown).toStrictEqual([true, true, true, true]);
  expect(items.map((item) => item.getAttribute("data-focus-ring"))).toStrictEqual(
    items.map(() => "inset"),
  );
});

it("高さ 500px の触る端末でも、「…」を下まで送って「初期の状態に戻す」を押せる", async () => {
  const menu = await openMenu();
  const frame = screen.getByRole("main").parentElement;

  // constraint: 枠は overflow が hidden なので、scrollIntoView を使わず、利用者が送れる「…」だけを送る
  expect(menu.scrollHeight).toBeGreaterThan(menu.clientHeight);
  expect(["auto", "scroll"]).toContain(getComputedStyle(menu).overflowY);
  menu.scrollTop = menu.scrollHeight;
  const reset = byId("menu-reset");
  const { left, top, width, height } = reset.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height - 2);

  expect(hit).toBe(reset);
  expect(menu.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    frame?.getBoundingClientRect().bottom ?? 0,
  );
  fireEvent.click(reset);
  await expect.poll(() => screen.getByRole("dialog").matches(":modal")).toBe(true);
});
