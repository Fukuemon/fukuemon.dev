import { INK_END } from "../../domain/intro-timing";
import { drawsInk, inkWaitMs, skipsIntro } from "./garden-input.logic";

/** この量（px）を超えてスクロールしていたら、イントロを終える */
const SCROLL_END_PX = 2;

/** イントロが動かす庭 */
export type IntroGarden = {
  /** 色を差して門をくぐる。文を出す時刻に `cards`、カメラが止まる時刻に `done` を呼ぶ */
  readonly enter: (handlers: { readonly cards: () => void; readonly done: () => void }) => void;
  /** 動かさずに最後の状態を描く */
  readonly skip: () => void;
  /** 庭を止めて、描く資源を手放す */
  readonly stop: () => void;
};

/** イントロが場面のバンドルの側から使うもの */
export type IntroContext = {
  readonly root: HTMLElement;
  /** 庭の操作を外すと abort する。abort した後は、イントロの listener を全て外し、class を付け直さない */
  readonly signal: AbortSignal;
  /** 和紙の文、ヘッダー、庭の中のボタンを出す。イントロの間に 1 回だけ呼ぶ */
  readonly reveal: () => void;
  /** 庭の操作を外し、ふつうのページに戻す */
  readonly leave: () => void;
  /** ページをスクロールできる庭で true にする。スクロールでもイントロを終える */
  readonly endsOnScroll?: boolean;
};

/**
 * 墨の絵を描き終えるのを待ち、色を差して門をくぐる。
 * 「スキップ」のボタン、Esc、Tab では、動かさずに最後の状態にする。
 * Tab は既定の動きを止めず、最後の状態でそのまま次の要素へフォーカスを移す。
 * 最後の状態にするときは、文とヘッダーの不透明度の遷移も class no-anim で止めて 1 度に出し、値が落ち着いた 2 フレーム後に外す。
 * 最後の状態を描く途中で描けなくなったときは、ctx.leave がふつうのページに戻しているので、class を付け直さない。
 * `ctx.endsOnScroll` のときは、2px を超えるスクロールでも、位置とフォーカスを変えずに最後の状態にする。呼んだ時点で超えていれば、すぐに最後の状態にする。
 *
 * @returns イントロを最後の状態にする関数。イントロが終わった後に呼んでも何もしない
 */
export function runIntro(
  garden: IntroGarden,
  cards: readonly HTMLElement[],
  ctx: IntroContext,
): () => void {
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
    root.classList.add("no-anim");
    garden.skip();
    if (ctx.signal.aborted) return;
    show();
    finish();
    if (focusHeading) cards[0]?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-anim")));
  };
  const end = () => {
    if (!introWiring.signal.aborted) jump(false);
  };
  const endIfScrolled = () => {
    if (scrollY > SCROLL_END_PX) end();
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
  if (ctx.endsOnScroll) {
    addEventListener("scroll", endIfScrolled, { ...introOn, passive: true });
    endIfScrolled();
  }
  afterInk(garden, ctx, introWiring.signal, (inkReadyAt) => {
    void inkDrawn(inkReadyAt).then(() => {
      if (introWiring.signal.aborted) return;
      root.classList.add("enter");
      performance.mark("garden-enter");
      garden.enter({ cards: show, done: finish });
    });
  });
  return end;
}

/**
 * 墨の線と署名を描き終えたら解決する。
 * 墨の線と署名の遷移は、墨の絵と署名のファイルを挿入した時点（ink-ready）から動くので、ファイルが遅く届くとその分だけ後ろにずれる。
 * そのため、挿入した後の遷移が終わるのを待ち、遷移を取れない場合に備えて ink-ready からの時刻（INK_END）も下限として待つ。
 * 松の円の不透明度の遷移は線より後に終わるので待たない。色が差した後も、松の円は現れ続けてよい。
 */
function inkDrawn(inkReadyAt: number): Promise<unknown> {
  const drawing = (
    document.querySelector("[data-garden-stage] .ink-gate")?.getAnimations({ subtree: true }) ?? []
  ).filter((a) => a instanceof CSSTransition && drawsInk(a.transitionProperty));
  const floor = new Promise((r) =>
    setTimeout(r, inkWaitMs(inkReadyAt, INK_END, performance.now())),
  );
  return Promise.allSettled([floor, ...drawing.map((a) => a.finished)]);
}

/**
 * 墨の絵と署名が挿入される（class `ink-ready`）のを待ち、挿入した時刻を渡して `run` を呼ぶ。
 * 届かなかったとき（class `ink-failed`）は、庭を止めて、ふつうのページに戻す。
 */
function afterInk(
  garden: IntroGarden,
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
