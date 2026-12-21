import type { Garden } from "./garden.adapter";
import { pointerOffset, stationStep } from "./garden-input.logic";

/**
 * 庭の中のボタン、矢印キー、セクションへのフォーカスで、和紙の間を移れるようにし、1 つ目の和紙を選ぶ。
 * 移るときは、見えなくなった和紙にフォーカスが残らないよう、移った先のボタンへフォーカスを移す。
 * 移った先の見出しは、同じ見出しを続けて書いても読み上げられるよう、live の領域をいったん空にしてから書く。
 * ポインタを細かく動かせる端末では、ポインタの位置でカメラを揺らす。
 * @param signal abort すると、付けた listener を全て外す
 */
export function wireNav(garden: Garden, cards: readonly HTMLElement[], signal: AbortSignal): void {
  const on = { signal };
  const nav = document.querySelector<HTMLElement>("[data-garden-nav]");
  const live = document.querySelector<HTMLElement>("[data-garden-live]");
  const stops = [...(nav?.querySelectorAll<HTMLButtonElement>("[data-station]") ?? [])];

  const select = (i: number, announce: boolean) => {
    const s = garden.go(i);
    stops.forEach((b, k) => b.setAttribute("aria-current", String(k === s)));
    cards.forEach((el, k) => el.classList.toggle("is-current", k === s));
    const focused = document.activeElement;
    if (focused && cards.some((el, k) => k !== s && el.contains(focused))) stops[s]?.focus();
    if (!announce || !live) return;
    live.textContent = "";
    requestAnimationFrame(() => {
      live.textContent = cards[s]?.querySelector("h1, h2")?.textContent?.trim() ?? "";
    });
  };
  stops.forEach((b, i) => b.addEventListener("click", () => select(i, true), on));
  cards.forEach((el, i) =>
    el.addEventListener(
      "focusin",
      () => {
        if (garden.current() !== i) select(i, false);
      },
      on,
    ),
  );
  addEventListener(
    "keydown",
    (e) => {
      const step = stationStep(e);
      if (step === 0) return;
      if (
        e.target instanceof Element &&
        e.target.closest("input, textarea, select, [contenteditable], [popover]")
      )
        return;
      select(garden.current() + step, true);
    },
    on,
  );
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  addEventListener(
    "pointermove",
    (e) => {
      if (fine.matches)
        garden.pointer(...pointerOffset(e.clientX, e.clientY, innerWidth, innerHeight));
    },
    on,
  );
  select(0, false);
}
