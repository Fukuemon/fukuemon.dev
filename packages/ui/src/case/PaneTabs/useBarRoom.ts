import { useCallback } from "react";

/** 下の帯が面の下端を覆う高さを、面の中身へ渡すカスタムプロパティの名前 */
const BAR_ROOM = "--app-pane-tabs-bar-room";

/** 帯の高さと下の余白を、帯の親に書く。隠れている間は高さが 0 になるので、直前の値を残す */
function writeBarRoom(bar: HTMLElement, root: HTMLElement): void {
  if (bar.offsetHeight === 0) return;
  const room = bar.offsetHeight + Number.parseFloat(getComputedStyle(bar).marginBottom);
  root.style.setProperty(BAR_ROOM, `${room}px`);
}

/** 帯の大きさが変わるたびに高さを書き直す。返す関数は監視をやめて、書いた値を消す */
function observeBar(bar: HTMLElement, root: HTMLElement): () => void {
  writeBarRoom(bar, root);
  const observer = new ResizeObserver(() => writeBarRoom(bar, root));
  observer.observe(bar, { box: "border-box" });
  return () => {
    observer.disconnect();
    root.style.removeProperty(BAR_ROOM);
  };
}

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
      return observeBar(bar, root);
    },
    [overlaid],
  );
}
