import { useCallback } from "react";

/** 下の帯が面の下端を覆う高さを、面の中身へ渡すカスタムプロパティの名前 */
const BAR_ROOM = "--app-pane-tabs-bar-room";

/**
 * 面に重ねた下の帯の高さと下の余白を、帯の親の `--app-pane-tabs-bar-room` に書く。
 * 中身を送る面は、この値を末尾の余白にする。帯が下でないときは書かない。
 *
 * @param overlaid - 帯を面に重ねているとき true にする
 * @returns 帯の要素に付ける ref
 */
export function useBarRoom(overlaid: boolean) {
  return useCallback(
    (bar: HTMLDivElement | null) => {
      const root = bar?.parentElement;
      // constraint: jsdom は ResizeObserver を持たない
      if (!bar || !root || !overlaid || typeof ResizeObserver === "undefined") return undefined;
      const write = () => {
        // constraint: 隠れている間は高さが 0 になるので、直前の値を残す
        if (bar.offsetHeight === 0) return;
        const room = bar.offsetHeight + Number.parseFloat(getComputedStyle(bar).marginBottom);
        root.style.setProperty(BAR_ROOM, `${room}px`);
      };
      write();
      const observer = new ResizeObserver(write);
      observer.observe(bar, { box: "border-box" });
      return () => {
        observer.disconnect();
        root.style.removeProperty(BAR_ROOM);
      };
    },
    [overlaid],
  );
}
