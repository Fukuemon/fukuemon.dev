import type { Locator } from "@playwright/test";

import { present } from "./present";

/** 要素ごとの矩形を、右端と中心の高さを添えて返す。中心の高さは整数に丸める。 */
export const layoutBoxes = (items: Locator[]) =>
  Promise.all(
    items.map(async (item) => {
      const box = present(await item.boundingBox());
      return { ...box, right: box.x + box.width, centerY: Math.round(box.y + box.height / 2) };
    }),
  );
