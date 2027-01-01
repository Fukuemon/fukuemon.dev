import type { Locator } from "@playwright/test";

/** 要素を持つ、送れる祖先を全て末尾まで送る。 */
export const scrollToEnd = (target: Locator) =>
  target.evaluate((element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (/(auto|scroll)/.test(overflowY)) node.scrollTop = node.scrollHeight;
    }
  });

/** 要素の下端が帯の上端より下にはみ出す高さ（px）。0 以下なら帯に隠れない。小数の誤差は 1px まで許す。 */
export const coveredBy = async (target: Locator, bar: Locator) => {
  const [box, barBox] = await Promise.all([target.boundingBox(), bar.boundingBox()]);
  if (!box || !barBox) return Number.POSITIVE_INFINITY;
  return box.y + box.height - barBox.y - 1;
};

/** 要素の中央を押すと、その要素かその子に届く。 */
export const hitsItself = (target: Locator) =>
  target.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return element.contains(hit);
  });
