// 最初の訪問のイントロの段を進める。墨の絵を描き終えるのを待ち、色を差して門をくぐる。
import { INK_END } from "../../domain/intro-timing";
import type { Garden } from "./garden";
import { drawsInk, inkWaitMs, skipsIntro } from "./garden-input";

/** イントロが場面のバンドルの側から使うもの */
export interface IntroContext {
  readonly root: HTMLElement;
  /** 庭の操作を外すと abort する。abort した後は、イントロの listener を全て外し、class を付け直さない */
  readonly signal: AbortSignal;
  /** 和紙の文、ヘッダー、庭の中のボタンを出す。イントロの間に 1 回だけ呼ぶ */
  readonly reveal: () => void;
  /** 庭の操作を外し、ふつうのページに戻す */
  readonly leave: () => void;
}

/**
 * 墨の絵を描き終えるのを待ち、色を差して門をくぐる。
 * 「スキップ」のボタン、Esc、Tab では、動かさずに最後の状態にする。
 * Tab は既定の動きを止めず、最後の状態でそのまま次の要素へフォーカスを移す。
 */
export function runIntro(garden: Garden, cards: readonly HTMLElement[], ctx: IntroContext): void {
  const { root } = ctx;
  const introWiring = new AbortController();
  const introOn = { signal: introWiring.signal };
  ctx.signal.addEventListener("abort", () => introWiring.abort(), introOn);
  let shown = false;
  const show = () => {
    if (shown) return;
    shown = true;
    ctx.reveal();
  };
  const finish = () => {
    introWiring.abort();
    root.classList.remove("intro", "enter");
    performance.mark("garden-intro-done");
  };
  const jump = (focusHeading: boolean) => {
    // 文とヘッダーの不透明度の遷移も止め、最後の状態を 1 度に出す。値が落ち着いた後に外す。
    root.classList.add("no-anim");
    garden.skip();
    // 最後の状態を描く途中で描けなくなると、leave がふつうのページに戻している。class を付け直さない。
    if (ctx.signal.aborted) return;
    show();
    finish();
    if (focusHeading) cards[0]?.querySelector<HTMLElement>("h1")?.focus();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-anim")));
  };
  document
    .querySelector("[data-garden-skip]")
    ?.addEventListener("click", () => jump(true), introOn);
  addEventListener(
    "keydown",
    (e) => {
      if (skipsIntro(e.key)) jump(false);
    },
    introOn,
  );
  // 墨の線と署名の遷移は、墨の絵と署名のファイルを挿入した時点（ink-ready）から動くので、ファイルが遅く届くとその分だけ後ろにずれる。届いてから、遷移が終わるのを待つ。遷移を取れない場合に備え、ink-ready からの時刻（INK_END）も下限として待つ。
  // 松の円の不透明度の遷移は線より後に終わるので待たない。色が差した後も、松の円は現れ続けてよい。
  afterInk(garden, ctx, introWiring.signal, (inkReadyAt) => {
    const drawing = (
      document.querySelector("[data-garden-stage] .ink-gate")?.getAnimations({ subtree: true }) ??
      []
    ).filter((a) => a instanceof CSSTransition && drawsInk(a.transitionProperty));
    const floor = new Promise((r) =>
      setTimeout(r, inkWaitMs(inkReadyAt, INK_END, performance.now())),
    );
    void Promise.allSettled([floor, ...drawing.map((a) => a.finished)]).then(() => {
      if (introWiring.signal.aborted) return;
      root.classList.add("enter");
      performance.mark("garden-enter");
      garden.enter({ cards: show, done: finish });
    });
  });
}

/**
 * 墨の絵と署名が挿入される（class `ink-ready`）のを待ち、挿入した時刻を渡して `run` を呼ぶ。
 * 届かなかったとき（class `ink-failed`）は、庭を止めて、ふつうのページに戻す。
 */
function afterInk(
  garden: Garden,
  ctx: IntroContext,
  signal: AbortSignal,
  run: (inkReadyAt: number) => void,
): void {
  const { root } = ctx;
  const check = (): boolean => {
    if (signal.aborted) return true;
    if (root.classList.contains("ink-ready")) {
      run(performance.getEntriesByName("ink-ready")[0]?.startTime ?? performance.now());
      return true;
    }
    if (!root.classList.contains("ink-failed")) return false;
    try {
      garden.stop();
    } catch (e) {
      console.error(e);
    } finally {
      ctx.leave();
    }
    return true;
  };
  if (check()) return;
  const observer = new MutationObserver(() => {
    if (check()) observer.disconnect();
  });
  observer.observe(root, { attributes: true, attributeFilter: ["class"] });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}
