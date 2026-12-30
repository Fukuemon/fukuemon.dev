// limit: 指を離した後に mouse のイベントも click も来ないときだけ使う予備の待ち時間で、拡大したページで WebKit が click まで待つ最大 350ms より長くする（https://webkit.org/blog/5610/more-responsive-tapping-on-ios/）。直す条件: click が来ないことを知らせるイベントができたとき
const TAP_CLICK_WAIT = 500;

/** 並びを押しているかを見る口。 */
export type PressWatch = {
  /** 並びを押してから、その `click` が終わるまで true を返す。 */
  isPressing: () => boolean;
  /** 見るのをやめる。押している途中でも `onEnd` を呼ばない。 */
  stop: () => void;
};

/**
 * 並びを押してから `click` の処理が終わるまでを見る。押す位置と離す位置の間で並びが動くと、`click` がタブに届かないためである。
 * `click` が来ない場合も終える。マウスは離したとき、指は `pointercancel` か `contextmenu` のときか、離してから `click` の来うる時間が過ぎたときに終える。どの場合も、別の場所を次に押すと終える。
 * `pointerdown` の無い `click`（キーボードと読み上げ）は、押したと扱わない。
 *
 * @param strip - 横に送る並び
 * @param onEnd - 押し終わったときに 1 回呼ぶ
 */
export function watchPress(strip: HTMLElement, onEnd: () => void): PressWatch {
  const listening = new AbortController();
  let pressing = false;
  let timer: number | undefined;

  const end = () => {
    window.clearTimeout(timer);
    if (!pressing) return;
    pressing = false;
    onEnd();
  };
  const endAfter = (wait: number) => {
    window.clearTimeout(timer);
    if (pressing) timer = window.setTimeout(end, wait);
  };
  const listen = <K extends keyof WindowEventMap>(
    type: K,
    listener: (event: WindowEventMap[K]) => void,
  ) => {
    window.addEventListener(type, listener, { capture: true, signal: listening.signal });
  };

  listen("pointerdown", (event) => {
    if (!event.isPrimary) return;
    window.clearTimeout(timer);
    if (event.target instanceof Node && strip.contains(event.target)) pressing = true;
    else end();
  });
  listen("pointerup", (event) => {
    if (event.isPrimary && event.pointerType !== "mouse") endAfter(TAP_CLICK_WAIT);
  });
  listen("pointercancel", (event) => {
    if (event.isPrimary) end();
  });
  listen("contextmenu", end);
  // constraint: click は mouseup の直後に同じ task で届くので、次の task で終えると click の処理の後になる(出典: https://w3c.github.io/uievents/#handle-native-mouse-click)
  listen("mouseup", () => endAfter(0));

  return {
    isPressing: () => pressing,
    stop: () => {
      listening.abort();
      window.clearTimeout(timer);
      pressing = false;
    },
  };
}
