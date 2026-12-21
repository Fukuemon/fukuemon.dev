/** 必要なときだけ次のフレームを描く、requestAnimationFrame のループ */
export interface FrameLoop {
  /** 次のフレームを 1 回だけ予約する。予約済みのときと、止めた後は何もしない */
  kick(): void;
  /** 予約したフレームを取り消す */
  cancel(): void;
  /** 予約したフレームを取り消し、今すぐ 1 フレームを描く */
  runNow(now: number): void;
}

/**
 * @param run フレームを描く。もう一度描くときは、`kick` を呼ぶ
 * @param stopped true を返す間は、フレームを予約せず、描かない
 */
export function createFrameLoop(run: (now: number) => void, stopped: () => boolean): FrameLoop {
  let raf = 0;
  const frame = (now: number): void => {
    raf = 0;
    if (stopped()) return;
    run(now);
  };
  const cancel = (): void => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  return {
    kick() {
      if (!raf && !stopped()) raf = requestAnimationFrame(frame);
    },
    cancel,
    runNow(now) {
      cancel();
      frame(now);
    },
  };
}
