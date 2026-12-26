/** 最後の書き込みから vm.sync() を呼ぶまでの時間。 */
const SYNC_DEBOUNCE_MS = 2_000;

/** ページの表示の状態を知らせる先。 */
export type PageEvents = {
  target: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  document: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
};

/**
 * vm.sync() を、書き込みの 2 秒後（デバウンス）と、ページが隠れたときと離れるときに呼ぶ。
 * dispose は、待っている分をすぐに呼んでから、受信をやめる。
 *
 * @param sync - 仮想マシンのディスクを永続領域へ同期する関数
 * @param page - `visibilitychange` と `pagehide` を購読するページイベント源
 * @returns 書き込み通知（`written`）と終了時の強制同期・解除（`dispose`）
 */
export function createSyncScheduler(sync: () => Promise<unknown>, page: PageEvents) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = async () => {
    clearTimeout(timer);
    await sync().catch((error: unknown) => console.warn("ディスクを同期できない", error));
  };
  const hidden = () => {
    if (page.document.visibilityState === "hidden") void now();
  };
  const leaving = () => void now();
  page.document.addEventListener("visibilitychange", hidden);
  page.target.addEventListener("pagehide", leaving);
  return {
    written: () => {
      clearTimeout(timer);
      timer = setTimeout(() => void now(), SYNC_DEBOUNCE_MS);
    },
    dispose: async () => {
      page.document.removeEventListener("visibilitychange", hidden);
      page.target.removeEventListener("pagehide", leaving);
      await now();
    },
  };
}
