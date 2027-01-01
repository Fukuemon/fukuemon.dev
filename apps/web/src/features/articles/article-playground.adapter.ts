/**
 * 記事の面（スマホは下から引き上がる面、PC は右の列）と、「コード」のボタンと下のバーの表示と操作。
 * 面の開閉と大きさ、読んでいる節の判定を持つ。枠の読み込みと接続は article-connection.adapter.ts が持つ。
 */
import {
  isPinchZoomed,
  KEYBOARD_SETTLE_MS,
  type KeyboardInsets,
  keyboardInsets,
  LOW_HEIGHT,
  placedInsets,
} from "@fukuemon/ui/keyboard";
import { PLAYGROUND_ORIGIN } from "../../shared/playground-origin";
import { createConnection, type Code, type Connection } from "./article-connection.adapter";
import {
  clampPaneWidth,
  paneWidthRange,
  releasedStop,
  sheetStops,
  type SheetStop,
} from "./pane-size.logic";
import { readingSection } from "./section-switch.logic";
import { type Release, watchGesture } from "./sheet-gesture.adapter";
import {
  LOW_NARROW,
  openedStop,
  shownStop,
  swipeDirection,
  swipeTarget,
} from "./sheet-gesture.logic";

/** 矢印キーの 1 回で仕切りを動かす幅 */
const SPLIT_STEP = 40;
/** 百分率の換算 */
const PERCENT = 100;
/** 横向きで面が止まる段 */
const LOW_STOPS: readonly SheetStop[] = ["closed", "full"];
/** 低い枠の行が 48px になる幅の上限。単位は rem */
const NARROW_FRAME_REM = 48;

type Parts = {
  root: HTMLElement;
  pane: HTMLElement;
  split: HTMLElement;
  grab: HTMLButtonElement;
  dock: HTMLElement;
  bar: HTMLElement;
  articleButton: HTMLButtonElement;
  openCode: HTMLButtonElement;
  dismiss: HTMLButtonElement;
  dialog: HTMLDialogElement;
};

type State = {
  codes: Code[];
  stop: SheetStop;
  /** 取っ手やバーで訪問者が選んだ段。エディタを押して広がった面は、入力を終えるとこの段に戻す */
  chosen: SheetStop;
  /** 入力中で、面を画面いっぱいに広げているか */
  expanded: boolean;
  opener: HTMLElement | undefined;
  paneWidth: number | undefined;
  /** 画面のキーボードで入力している間の値 */
  insets: KeyboardInsets | undefined;
  /** 面を置く値。回す途中で insets を保っている間は、面の高さが残るように抑える */
  placed: KeyboardInsets | undefined;
  /** insets を最後に測り直したときの、表示領域の高さ */
  measuredHeight: number;
  /** 拡大中に、知らせが止んでから閉じたかを判定し直すタイマー */
  settleTimer: number | undefined;
  /** 本文の位置が操作で変わる間、節を判定しないための予約 */
  holdFrame: number | undefined;
};

type Context = {
  parts: Parts;
  state: State;
  wide: MediaQueryList;
  /** 低い横向き。面は全面と閉じた状態だけで止まる */
  low: MediaQueryList;
  /** 指で面を引いている途中の動きを捨てる */
  abortDrags: (() => void)[];
  history: BackStop;
  connection: Connection;
};

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`記事の面の要素が無い: ${selector}`);
  return element;
}

function readParts(root: HTMLElement): Parts {
  return {
    root,
    pane: find(root, "[data-pane]"),
    split: find(root, "[data-split]"),
    grab: find(root, "[data-grab]"),
    dock: find(root, "[data-dock]"),
    bar: find(root, "[data-pane-bar]"),
    articleButton: find(root, '[data-bar="article"]'),
    openCode: find(root, "[data-open-code]"),
    dismiss: find(root, "[data-dismiss]"),
    dialog: find(root, "[data-discard]"),
  };
}

/** 原稿に直に書いた HTML の属性で、ほかの origin や javascript: を iframe に読ませない */
function readCode(element: HTMLElement): Code | undefined {
  const { playgroundSrc: src, playgroundTitle: title } = element.dataset;
  if (!src) return undefined;
  const url = new URL(src, location.href);
  if (url.origin !== PLAYGROUND_ORIGIN) return undefined;
  const id = url.searchParams.get("project") ?? src;
  return {
    id,
    name: id.split("/").at(-1) ?? id,
    src,
    title: title ?? "実行環境",
    sql: element.dataset["playgroundTool"] === "sql",
    element,
  };
}

/** 端末の「戻る」で面を閉じるために、面を開くときは履歴を 1 つ足す */
type BackStop = { sync: (open: boolean) => void };

/** 面を開く前の項目と、面のために足した項目の印 */
type HistoryMark = "articleOrigin" | "articlePane";

const hasMark = (state: unknown, mark: HistoryMark): boolean =>
  typeof state === "object" && state !== null && mark in state;

const markEntry = (mark: HistoryMark): void =>
  history.replaceState({ ...history.state, [mark]: true }, "");

// limit: 閉じるときに history.back() を呼ぶと、読んでいた位置が戻り、枠の中で移動したページも戻る。足した項目は残して使い回すので、閉じた後の「戻る」は 1 回何も起こさない
function createBackStop(close: () => void, keepsEntry: () => boolean): BackStop {
  addEventListener("popstate", (event) => {
    if (hasMark(event.state, "articleOrigin")) close();
    else if (!hasMark(event.state, "articlePane") && keepsEntry()) markEntry("articlePane");
  });
  // constraint: 元の項目の位置は「戻る」で復元させないが、読み込み直しとページの移動の後は復元させる
  const restoreOnOrigin = (restoration: ScrollRestoration) => () => {
    if (hasMark(history.state, "articleOrigin")) history.scrollRestoration = restoration;
  };
  addEventListener("pagehide", restoreOnOrigin("auto"));
  addEventListener("pageshow", restoreOnOrigin("manual"));
  return {
    sync(open) {
      if (!open || hasMark(history.state, "articlePane")) return;
      markEntry("articleOrigin");
      history.scrollRestoration = "manual";
      history.pushState({ articlePane: true }, "");
      history.scrollRestoration = "auto";
    },
  };
}

/** 全面の面の背後にある本文とヘッダーに、フォーカスを移させない */
function setBackgroundInert(root: HTMLElement, inert: boolean): void {
  for (const element of document.body.children) {
    if (element !== root && element instanceof HTMLElement) element.inert = inert;
  }
}

const coveredHeight = (state: State): number => state.placed?.covered ?? 0;

/** 選んだ段を、今の画面で表示する段にする */
const stopOf = ({ state, low, wide }: Context): SheetStop =>
  shownStop(state.stop, low.matches && !wide.matches);

/** 段の高さ。入力中に広げた面は、上端も見えている領域に合わせる */
function shownHeight(state: State, stops: Record<SheetStop, number>, stop: SheetStop): number {
  if (!state.expanded || !state.placed) return stops[stop];
  const { covered, bottom, top } = state.placed;
  return Math.max(0, stops.full + covered - bottom - top);
}

function renderSheet(context: Context): void {
  const { parts, state, wide } = context;
  // constraint: 指で引いている間の高さは指の位置で決めるので、枠の知らせで描き直さない
  if (wide.matches || parts.root.hasAttribute("data-dragging")) return;
  const stops = sheetStops(innerHeight, coveredHeight(state));
  const stop = state.expanded ? "full" : stopOf(context);
  const height = shownHeight(state, stops, stop);
  parts.root.style.setProperty("--sheet-height", `${Math.max(height, stops.half)}px`);
  parts.root.style.setProperty("--sheet-offset", `${Math.max(0, stops.half - height)}px`);
  parts.root.style.setProperty("--sheet-full-ratio", stop === "full" ? "1" : "0");
  document.documentElement.style.setProperty(
    "--article-room",
    state.stop === "closed" ? "calc(6rem + env(safe-area-inset-bottom))" : `${stops.half}px`,
  );
}

/** 指定した幅を、今の画面の幅の範囲に収める */
function paneWidth(state: State): number {
  const range = paneWidthRange(innerWidth);
  return clampPaneWidth(state.paneWidth ?? range.initial, range.min, range.max);
}

function renderSplit(context: Context): void {
  const { parts, state } = context;
  const range = paneWidthRange(innerWidth);
  const width = paneWidth(state);
  const percent = (value: number) => String(Math.round((value / innerWidth) * PERCENT));
  document.documentElement.style.setProperty("--article-pane-width", `${width}px`);
  parts.split.setAttribute("aria-valuemin", percent(range.min));
  parts.split.setAttribute("aria-valuemax", percent(range.max));
  parts.split.setAttribute("aria-valuenow", percent(width));
}

function render(context: Context): void {
  const { parts, state, wide, history: back } = context;
  const open = state.stop !== "closed";
  const at = stopOf(context);
  const full = at === "full" && !wide.matches;
  // constraint: 面の開閉は、左右に並ぶ幅では本文を折り返し直し、下の面の幅では末尾の余白を変えて、どちらもスクロールを起こす
  if (open !== document.documentElement.hasAttribute("data-article-pane")) holdScroll(context);
  parts.pane.dataset["at"] = at;
  parts.pane.inert = !open;
  parts.grab.setAttribute("aria-expanded", String(full));
  parts.bar.hidden = !open;
  parts.openCode.hidden = open;
  document.documentElement.toggleAttribute("data-article-pane", open);
  back.sync(open && !wide.matches);
  renderSheet(context);
  renderSplit(context);
  context.connection.render();
  renderModal(context);
}

/** 本文を覆う面（全面の段か、入力中に広げた面）の背後を操作できなくし、面とバーをダイアログにする */
function renderModal(context: Context): void {
  const { parts, state, wide } = context;
  const modal =
    state.stop !== "closed" && (state.expanded || (stopOf(context) === "full" && !wide.matches));
  setBackgroundInert(parts.root, modal);
  // constraint: 背後を inert にするので、支援技術にもモーダルのダイアログとして伝える。面だけに付けると下のバーに届かないので、両方を含む要素に付ける
  const attributes = { role: "dialog", "aria-modal": "true", "aria-label": "コードの実行環境" };
  for (const [name, value] of Object.entries(attributes)) {
    if (modal) parts.root.setAttribute(name, value);
    else parts.root.removeAttribute(name);
  }
}

function close(context: Context): void {
  const { parts, state } = context;
  if (state.stop === "closed") return;
  for (const abort of context.abortDrags) abort();
  // constraint: バーは閉じると隠れるので、バーにあるフォーカスも開いたボタンに戻す
  const hadFocus = [parts.pane, parts.dock].some((area) => area.contains(document.activeElement));
  state.stop = "closed";
  state.chosen = "closed";
  render(context);
  refitKeyboard(context);
  const opener = state.opener;
  const lost = document.activeElement === document.body;
  if (!opener || !(hadFocus || lost)) return;
  // constraint: 幅 48rem 以上では「コード」を含む下の段が表示されず、focus() が何もしない
  const target = opener.getClientRects().length ? opener : context.connection.shownButton();
  target?.focus({ preventScroll: true });
}

function setStop(context: Context, stop: SheetStop): void {
  if (stop === "closed") {
    close(context);
    return;
  }
  context.state.stop = stop;
  context.state.chosen = stop;
  render(context);
}

function show(context: Context, opener: HTMLElement): void {
  const { state } = context;
  if (state.stop === "closed") {
    state.opener = opener;
    const stop = openedStop(context.low.matches && !context.wide.matches);
    state.stop = stop;
    state.chosen = stop;
  }
  render(context);
  context.connection.frame()?.focus({ preventScroll: true });
}

/** 読んでいる節を判定して、接続の側に渡す */
function follow(context: Context): void {
  const { state, wide } = context;
  const visible =
    innerHeight - (wide.matches || state.stop === "closed" ? 0 : sheetStops(innerHeight, 0).half);
  const tops = state.codes.map(
    (code) =>
      (code.element.closest(".playground-code") ?? code.element).getBoundingClientRect().top,
  );
  const reading = state.codes[readingSection(tops, visible)];
  if (reading) context.connection.follow(reading);
}

/** 大きさや本文の幅を変える操作で起きるスクロールが届くまで、節を判定しない */
function holdScroll({ state }: Context): void {
  if (state.holdFrame !== undefined) cancelAnimationFrame(state.holdFrame);
  // constraint: 折り返し直しのスクロールは次の描画で知らされるので、2 フレーム待つ
  state.holdFrame = requestAnimationFrame(() => {
    state.holdFrame = requestAnimationFrame(() => {
      state.holdFrame = undefined;
    });
  });
}

/** 拡大、大きさの変更、仕切りの移動、面の開閉で起きたスクロールでは、節を変えない */
function watchScroll(context: Context): void {
  // limit: 判定を止めている間に届いたスクロールは後で判定し直さず、次のスクロールで判定する
  const onScroll = () => {
    if (context.state.holdFrame === undefined) follow(context);
  };
  addEventListener("scroll", onScroll, { passive: true });
}

/** 指で面を引く操作。引き始めの高さは、見えている位置から求める */
type SheetDrag = {
  hold: () => void;
  move: (dy: number) => void;
  release: (release: Release) => void;
  restore: () => void;
};

/** 面の下端より上に見えている高さ。動いている途中の位置も含む */
function visibleHeight({ parts }: Context): number {
  const bottom = Number.parseFloat(getComputedStyle(parts.pane).bottom) || 0;
  return Math.max(0, innerHeight - bottom - parts.pane.getBoundingClientRect().top);
}

function placeSheet({ parts, state }: Context, wanted: number): void {
  const stops = sheetStops(innerHeight, coveredHeight(state));
  const height = Math.min(stops.full, Math.max(0, wanted));
  parts.root.style.setProperty("--sheet-height", `${Math.max(height, stops.half)}px`);
  parts.root.style.setProperty("--sheet-offset", `${Math.max(0, stops.half - height)}px`);
}

/** 引いて離したときに止める。横向きで全面に戻るときは、縦向きで戻す段を残すために、選んだ段を変えない */
function settle(context: Context, height: number, velocity: number): void {
  const { state, low } = context;
  const stops = sheetStops(innerHeight, coveredHeight(state));
  const next = releasedStop(stops, height, velocity, low.matches ? LOW_STOPS : undefined);
  if (low.matches && next === "full" && state.stop !== "closed") render(context);
  else setStop(context, next);
}

function sheetDrag(context: Context): SheetDrag {
  const { root } = context.parts;
  let from = 0;
  const restore = () => {
    if (!root.hasAttribute("data-dragging")) return;
    root.removeAttribute("data-dragging");
    renderSheet(context);
  };
  return {
    hold() {
      from = visibleHeight(context);
      root.toggleAttribute("data-dragging", true);
      placeSheet(context, from);
    },
    move: (dy) => placeSheet(context, from - dy),
    release({ dy, velocityY }) {
      root.removeAttribute("data-dragging");
      settle(context, from - dy, -velocityY);
    },
    restore,
  };
}

/** 面の上の取っ手を引くと高さが指に追い、離すと近い段に止まる。押すだけなら半分と全面を行き来し、横向きは閉じる */
function watchGrab(context: Context): void {
  const { parts, state, low } = context;
  const drag = sheetDrag(context);
  context.abortDrags.push(
    watchGesture(parts.grab, {
      holds: true,
      press: drag.hold,
      accept: (axis) => axis === "y",
      move: (_, _dx, dy) => drag.move(dy),
      release: (_, release, cancelled) => (cancelled ? drag.restore() : drag.release(release)),
      drop: drag.restore,
    }),
  );
  parts.grab.addEventListener("click", () => {
    if (low.matches) setStop(context, "closed");
    else setStop(context, state.stop === "full" ? "half" : "full");
  });
}

/** バーを横に送れる間は、左右の払いを画面の切り替えにしない */
const scrollsSideways = (bar: HTMLElement): boolean => bar.scrollWidth > bar.clientWidth + 1;

/** 左右に払った向きの、次の使える項目を押す */
function switchPane({ parts }: Context, direction: 1 | -1): void {
  const items = [...parts.bar.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) => !button.hidden,
  );
  const current = items.findIndex((button) => button.getAttribute("aria-pressed") === "true");
  const next = swipeTarget(
    items.map((button) => button.getAttribute("aria-disabled") !== "true"),
    current,
    direction,
  );
  if (next !== undefined) items[next]?.click();
}

/** 面の高さか位置が、動いている途中か */
const isSliding = (pane: HTMLElement): boolean =>
  pane.getAnimations().some(
    (animation) =>
      animation instanceof CSSTransition &&
      // constraint: block-size の transition を、ブラウザは height の名前で返すことがある
      ["translate", "block-size", "height"].includes(animation.transitionProperty),
  );

/** 下のバーを上下に引くと面の高さが指に追い、左右に払うと隣の画面へ移る */
function watchBar(context: Context): void {
  const { parts, wide } = context;
  const drag = sheetDrag(context);
  context.abortDrags.push(
    watchGesture(parts.bar, {
      press() {
        if (!wide.matches && isSliding(parts.pane)) drag.hold();
      },
      accept(axis) {
        if (axis === "x") {
          // constraint: 左右の動きは面を引かず、release も面を戻さないので、止めた面はここで戻す
          drag.restore();
          return !scrollsSideways(parts.bar);
        }
        if (wide.matches) return false;
        drag.hold();
        return true;
      },
      move: (axis, _dx, dy) => {
        if (axis === "y") drag.move(dy);
      },
      release(axis, release, cancelled) {
        if (axis === "y") return cancelled ? drag.restore() : drag.release(release);
        if (cancelled) return;
        const direction = swipeDirection(release.dx, release.velocityX);
        if (direction) switchPane(context, direction);
      },
      drop: drag.restore,
    }),
  );
  // constraint: 横に送れるバーはブラウザに横の動きを渡すので、収まるかを大きさの変化のたびに測る
  const observer = new ResizeObserver(() =>
    parts.bar.toggleAttribute("data-scrolls", scrollsSideways(parts.bar)),
  );
  for (const element of [parts.bar, ...parts.bar.children]) observer.observe(element);
  // constraint: iOS の Safari は、touchstart の受け口が無いと押している間の :active を当てない
  parts.dock.addEventListener("touchstart", () => {}, { passive: true });
}

/**
 * 枠の行の高さが変わる条件を `html` に書き、面を開いている間の記事のヘッダーを同じ高さにする。
 * 枠の大きさから決めるので、接続を待たない。
 */
function watchRowHeight(root: HTMLElement): void {
  const slot = find(root, "[data-frame-slot]");
  new ResizeObserver(([entry]) => {
    if (!entry) return;
    const { width, height } = entry.contentRect;
    // constraint: 境目は枠の配置と行の高さの条件（apps/playground の useLayoutMode と band.module.css）にそろえる
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const row =
      height >= LOW_HEIGHT ? undefined : width < NARROW_FRAME_REM * rem ? "low-narrow" : "low";
    if (row) document.documentElement.dataset["articleRow"] = row;
    else delete document.documentElement.dataset["articleRow"];
  }).observe(slot);
}

function watchSplit(context: Context): void {
  const { parts, state } = context;
  const resize = (width: number) => {
    const range = paneWidthRange(innerWidth);
    state.paneWidth = clampPaneWidth(width, range.min, range.max);
    holdScroll(context);
    renderSplit(context);
  };
  const current = () => paneWidth(state);
  let start: { x: number; width: number } | undefined;
  parts.split.addEventListener("pointerdown", (event) => {
    parts.split.setPointerCapture(event.pointerId);
    start = { x: event.clientX, width: current() };
    parts.root.toggleAttribute("data-dragging", true);
  });
  parts.split.addEventListener("pointermove", (event) => {
    if (start) resize(start.width + start.x - event.clientX);
  });
  const release = () => {
    start = undefined;
    parts.root.removeAttribute("data-dragging");
  };
  parts.split.addEventListener("pointerup", release);
  parts.split.addEventListener("pointercancel", release);
  parts.split.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: SPLIT_STEP, ArrowRight: -SPLIT_STEP }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    resize(current() + step);
  });
}

/**
 * 画面のキーボードが出たら、面をキーボードの上に寄せ、バーを隠す。
 * 幅 48rem 未満の画面と高さ 500px 未満の画面では、面も画面いっぱいに広げて枠に知らせ、閉じると訪問者が選んだ段に戻す。
 */
function fitKeyboard(context: Context, viewport: VisualViewport, mayClose = false): void {
  const { state, parts } = context;
  clearTimeout(state.settleTimer);
  const typing = state.stop !== "closed" && document.activeElement === context.connection.frame();
  const previous = state.insets;
  state.insets = typing
    ? keyboardInsets(
        {
          layoutHeight: innerHeight,
          layoutWidth: document.documentElement.clientWidth,
          height: viewport.height,
          offsetTop: viewport.offsetTop,
          scale: viewport.scale,
        },
        state.insets,
        mayClose,
      )
    : undefined;
  const { insets } = state;
  const held = insets === previous && innerHeight !== state.measuredHeight;
  if (insets !== previous) state.measuredHeight = innerHeight;
  const placed = insets && held ? placedInsets(insets, innerHeight) : insets;
  state.placed = placed;
  if (!mayClose && insets && isPinchZoomed(viewport.scale)) {
    state.settleTimer = window.setTimeout(
      () => fitKeyboard(context, viewport, true),
      KEYBOARD_SETTLE_MS,
    );
  }
  setPixels(parts.root, "--keyboard", placed?.bottom);
  setPixels(parts.root, "--viewport-top", placed?.top);
  parts.root.toggleAttribute("data-typing", insets !== undefined);
  const low = innerHeight < LOW_HEIGHT;
  const expanded = insets !== undefined && (!context.wide.matches || low);
  const collapsed = state.expanded && !expanded && state.stop !== "closed";
  state.expanded = expanded;
  parts.root.toggleAttribute("data-expanded", expanded);
  context.connection.setTyping({ typing: expanded, hideFileTabs: expanded && low });
  if (collapsed && state.stop !== state.chosen) {
    state.stop = state.chosen;
    render(context);
  } else {
    renderSheet(context);
  }
  renderModal(context);
}

function setPixels(element: HTMLElement, property: string, value: number | undefined): void {
  if (value) element.style.setProperty(property, `${value}px`);
  else element.style.removeProperty(property);
}

function refitKeyboard(context: Context): void {
  if (visualViewport) fitKeyboard(context, visualViewport);
}

function watchButtons(context: Context): void {
  const { parts, state } = context;
  document.addEventListener("click", (event) => {
    const { target } = event;
    const button =
      target instanceof Element ? target.closest<HTMLElement>(".playground-embed-open") : null;
    const embed = button?.closest<HTMLElement>("[data-playground-embed]");
    const code = state.codes.find((candidate) => candidate.element === embed);
    if (button && code) context.connection.open(code, button);
  });
  parts.articleButton.addEventListener("click", () => close(context));
  parts.dismiss.addEventListener("click", () => close(context));
  document.addEventListener("keydown", (event) => {
    // constraint: 開いているモーダルの dialog（破棄の確認、図の拡大）の Escape は、その dialog だけを閉じる
    if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (state.stop === "closed") return;
    const halves = stopOf(context) === "full" && !context.wide.matches && !context.low.matches;
    setStop(context, halves ? "half" : "closed");
  });
}

/** 横に収まらないコードの枠は Expressive Code が名前の無い region にするので、埋め込みごとの名前を付ける */
function nameCodeRegions(codes: Code[]): void {
  for (const code of codes) {
    const pre = code.element.closest(".playground-code")?.querySelector("pre");
    if (!pre) continue;
    const name = () => {
      if (pre.getAttribute("role") === "region")
        pre.setAttribute("aria-label", `${code.name} のコード`);
      else pre.removeAttribute("aria-label");
    };
    new MutationObserver(name).observe(pre, { attributeFilter: ["role"] });
    name();
  }
}

/**
 * 記事の面とバーを使えるようにする。本文に実行環境の埋め込みがあるページで 1 回呼ぶ。
 *
 * @example
 * mountArticlePlayground();
 */
export function mountArticlePlayground(): void {
  const root = document.querySelector<HTMLElement>("[data-article-playground]");
  const codes = [...document.querySelectorAll<HTMLElement>("[data-playground-embed]")]
    .map(readCode)
    .filter((code) => code !== undefined);
  const first = codes[0];
  if (!root || !first) return;
  const parts = readParts(root);
  const wide = matchMedia("(min-width: 48rem)");
  const context: Context = {
    parts,
    wide,
    low: matchMedia(LOW_NARROW),
    abortDrags: [],
    history: createBackStop(
      () => close(context),
      () => !wide.matches && context.state.stop !== "closed",
    ),
    connection: createConnection(root, [first, ...codes.slice(1)], {
      isOpen: () => context.state.stop !== "closed",
      isWide: () => wide.matches,
      show: (opener) => show(context, opener),
      close: () => close(context),
      // constraint: 枠はエディタを押すと面を広げるよう求める。訪問者が選んだ段ではないので、chosen は変えない
      expand: () => {
        // constraint: 横向きは開いた面がもう全面なので、縦向きで戻す段を変えない
        if (wide.matches || context.low.matches || context.state.stop === "closed") return;
        // constraint: 枠の中の拡大率は常に 1 なので、拡大は記事の側で判定する。拡大中に広げると、キーボードを閉じても段が戻らない
        if (isPinchZoomed(visualViewport?.scale ?? 1)) return;
        context.state.stop = "full";
        render(context);
      },
      rerender: () => render(context),
      refitKeyboard: () => refitKeyboard(context),
    }),
    state: {
      codes,
      stop: "closed",
      chosen: "closed",
      expanded: false,
      opener: undefined,
      paneWidth: undefined,
      insets: undefined,
      placed: undefined,
      measuredHeight: 0,
      settleTimer: undefined,
      holdFrame: undefined,
    },
  };
  root.hidden = false;
  nameCodeRegions(codes);
  watchRowHeight(root);
  watchButtons(context);
  watchScroll(context);
  watchGrab(context);
  watchBar(context);
  watchSplit(context);
  const viewport = visualViewport;
  viewport?.addEventListener("resize", () => {
    // constraint: 拡大は window の resize を起こさないことがある
    holdScroll(context);
    fitKeyboard(context, viewport);
  });
  viewport?.addEventListener("scroll", () => fitKeyboard(context, viewport));
  document.addEventListener("focusin", () => refitKeyboard(context));
  wide.addEventListener("change", () => {
    render(context);
    context.connection.reconnect();
  });
  let width = innerWidth;
  addEventListener("resize", () => {
    // constraint: 引いている間に端末を回すと面が途中の高さで残るので、幅が変わったら引く操作を捨てる
    if (width !== innerWidth) for (const abort of context.abortDrags) abort();
    width = innerWidth;
    holdScroll(context);
    // constraint: 端末を回すと、innerHeight が visualViewport の知らせより後に変わることがある
    refitKeyboard(context);
    renderSheet(context);
    renderSplit(context);
  });
  render(context);
}
