/**
 * 帯のボタン、「最初に戻る」、`aria-current`、読み上げの通知、フォーカスをつなぐ。
 * 読み上げにはボタンの名前（プロフィール、経歴、ポートフォリオ）を 1 回だけ書き出し、スクロールでは書き出さない。
 * キーボードでボタンを押したときだけ、移動先の見出しへフォーカスを移す。
 * @param sections プロフィール、経歴、ポートフォリオの順のセクション要素
 * @param go 指定した場所へ移動する処理。`land` は本文の移動・現在位置・読み上げを行い、移動後の `scrollY` を返す。`focus` はキーボード操作時のみ渡される見出しフォーカス処理
 * @param signal abort すると、付けたイベントリスナーを外し、「最初に戻る」ボタンを再び隠す
 * @returns 帯の `aria-current` を更新する関数
 * @example
 * ```ts
 * const { mark } = wireStations(sections, (_index, land, focus) => { land(); focus?.(); }, controller.signal);
 * ```
 */
export function wireStations(
  sections: readonly HTMLElement[],
  go: (index: number, land: () => number, focus: (() => void) | null) => void,
  signal: AbortSignal,
): Readonly<{ mark: (index: number) => void }> {
  const stops = [...document.querySelectorAll<HTMLButtonElement>("[data-station]")];
  const live = document.querySelector<HTMLElement>("[data-garden-live]");
  const top = document.querySelector<HTMLButtonElement>("[data-garden-top]");
  let current = -1;
  let liveRaf = 0;

  const mark = (index: number): void => {
    if (index === current) return;
    current = index;
    stops.forEach((stop, i) => stop.setAttribute("aria-current", String(i === index)));
  };

  const announce = (label: string): void => {
    if (!live || !label) return;
    cancelAnimationFrame(liveRaf);
    if (live.textContent === label) {
      live.textContent = "";
      liveRaf = requestAnimationFrame(() => {
        live.textContent = label;
      });
    } else {
      live.textContent = label;
    }
  };

  const focusHeading = (index: number): void => {
    const heading = sections[index]?.querySelector<HTMLElement>("h1, h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  const landAt = (index: number): number => {
    const section = sections[index];
    if (!section) return scrollY;
    const targetTop = Math.max(0, Math.round(section.getBoundingClientRect().top + scrollY));
    scrollTo({ top: targetTop, behavior: "instant" });
    mark(index);
    announce(stops[index]?.textContent?.trim() ?? "");
    return scrollY;
  };

  const move = (index: number, byKeyboard: boolean): void => {
    go(index, () => landAt(index), byKeyboard ? () => focusHeading(index) : null);
  };

  stops.forEach((stop, i) =>
    stop.addEventListener("click", (event) => move(i, event.detail === 0), { signal }),
  );
  if (top) {
    top.hidden = false;
    top.addEventListener("click", (event) => move(0, event.detail === 0), { signal });
    signal.addEventListener(
      "abort",
      () => {
        top.hidden = true;
        cancelAnimationFrame(liveRaf);
      },
      { once: true },
    );
  } else {
    signal.addEventListener("abort", () => cancelAnimationFrame(liveRaf), { once: true });
  }

  return { mark };
}
