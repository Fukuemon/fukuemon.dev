/**
 * 記事の面（スマホは下から引き上がる面、PC は右の列）と下のバーの操作。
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

/** この位置より上では、バーを縮めない */
const SHRINK_AFTER = 40;
/** これより小さい指の動きは、押した操作とみなす */
const DRAG_SLOP = 8;
/** 矢印キーの 1 回で仕切りを動かす幅 */
const SPLIT_STEP = 40;
/** 百分率と秒の換算 */ const PERCENT = 100;
const MS_PER_SECOND = 1000; /** 離した速さを測る時間の幅 */
const VELOCITY_WINDOW_MS = 90;

type Parts = {
  root: HTMLElement;
  pane: HTMLElement;
  split: HTMLElement;
  grab: HTMLButtonElement;
  dock: HTMLElement;
  articleButton: HTMLButtonElement;
  codeButton: HTMLButtonElement;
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
};

type Context = {
  parts: Parts;
  state: State;
  wide: MediaQueryList;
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
    articleButton: find(root, '[data-bar="article"]'),
    codeButton: find(root, '[data-bar="editor"]'),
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

/** 段の高さ。入力中に広げた面は、上端も見えている領域に合わせる */
function shownHeight(state: State, stops: Record<SheetStop, number>): number {
  if (!state.expanded || !state.placed) return stops[state.stop];
  const { covered, bottom, top } = state.placed;
  return Math.max(0, stops.full + covered - bottom - top);
}

function renderSheet(context: Context): void {
  const { parts, state, wide } = context;
  if (wide.matches) return;
  const stops = sheetStops(innerHeight, coveredHeight(state));
  const stop = state.expanded ? "full" : state.stop;
  const height = shownHeight(state, stops);
  parts.root.style.setProperty("--sheet-height", `${Math.max(height, stops.half)}px`);
  parts.root.style.setProperty("--sheet-offset", `${Math.max(0, stops.half - height)}px`);
  parts.root.style.setProperty("--sheet-full-ratio", stop === "full" ? "1" : "0");
  document.documentElement.style.setProperty(
    "--article-room",
    state.stop === "closed" ? "6rem" : `${stops.half}px`,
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
  const full = state.stop === "full" && !wide.matches;
  parts.pane.dataset["at"] = state.stop;
  parts.pane.inert = !open;
  parts.grab.setAttribute("aria-expanded", String(full));
  parts.articleButton.setAttribute("aria-pressed", String(!open));
  document.documentElement.toggleAttribute("data-article-pane", open);
  back.sync(open && !wide.matches);
  renderSheet(context);
  renderSplit(context);
  context.connection.render();
  renderModal(context);
}

/** 本文を覆う面（全面の段か、入力中に広げた面）の背後を操作できなくし、面をダイアログにする */
function renderModal({ parts, state, wide }: Context): void {
  const modal =
    state.stop !== "closed" && (state.expanded || (state.stop === "full" && !wide.matches));
  setBackgroundInert(parts.root, modal);
  // constraint: 背後を inert にするので、支援技術にもモーダルのダイアログとして伝える
  parts.pane.setAttribute("role", modal ? "dialog" : "complementary");
  if (modal) parts.pane.setAttribute("aria-modal", "true");
  else parts.pane.removeAttribute("aria-modal");
}

function close(context: Context): void {
  const { parts, state } = context;
  if (state.stop === "closed") return;
  const hadFocus = parts.pane.contains(document.activeElement);
  state.stop = "closed";
  state.chosen = "closed";
  render(context);
  refitKeyboard(context);
  const opener = state.opener;
  const lost = document.activeElement === document.body;
  if (opener?.isConnected && (hadFocus || lost || document.activeElement === parts.articleButton)) {
    opener.focus({ preventScroll: true });
  }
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
  const { parts, state } = context;
  if (state.stop === "closed") {
    state.opener = opener;
    state.stop = "half";
    state.chosen = "half";
  }
  delete parts.dock.dataset["small"];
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

/** 本文を読み進めるとバーを縮め、戻ると広げる。面を開いている間と、動きを減らす設定では縮めない */
function shrinkDock(context: Context, down: boolean): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || context.state.stop !== "closed") {
    return;
  }
  context.parts.dock.toggleAttribute("data-small", down && scrollY > SHRINK_AFTER);
}

/** 拡大と大きさの変更で起きたスクロールでは、節もバーも変えない */
function watchScroll(context: Context): void {
  let lastY = scrollY;
  let size = `${innerWidth}x${innerHeight}`;
  const onScroll = () => {
    const down = Math.max(0, scrollY) > lastY;
    lastY = Math.max(0, scrollY);
    const now = `${innerWidth}x${innerHeight}`;
    if (now === size) {
      follow(context);
      shrinkDock(context, down);
    }
    size = now;
  };
  addEventListener("scroll", onScroll, { passive: true });
}

type Point = { y: number; time: number };

/** 面の上の取っ手を引くと高さが指に追い、離すと近い段に止まる。押すだけなら半分と全面を行き来する */
function watchGrab(context: Context): void {
  const { parts, state } = context;
  let start: { y: number; height: number } | undefined;
  let points: Point[] = [];
  let dragged = false;
  const heightAt = (y: number) =>
    start ? start.height + start.y - y : sheetStops(innerHeight, coveredHeight(state))[state.stop];
  parts.grab.addEventListener("pointerdown", (event) => {
    parts.grab.setPointerCapture(event.pointerId);
    start = { y: event.clientY, height: sheetStops(innerHeight, coveredHeight(state))[state.stop] };
    points = [{ y: event.clientY, time: event.timeStamp }];
    dragged = false;
  });
  parts.grab.addEventListener("pointermove", (event) => {
    if (!start || (!dragged && Math.abs(event.clientY - start.y) < DRAG_SLOP)) return;
    dragged = true;
    points.push({ y: event.clientY, time: event.timeStamp });
    const stops = sheetStops(innerHeight, coveredHeight(state));
    const height = Math.min(stops.full, Math.max(0, heightAt(event.clientY)));
    parts.root.toggleAttribute("data-dragging", true);
    parts.root.style.setProperty("--sheet-height", `${Math.max(height, stops.half)}px`);
    parts.root.style.setProperty("--sheet-offset", `${Math.max(0, stops.half - height)}px`);
  });
  const release = (event: PointerEvent) => {
    parts.root.removeAttribute("data-dragging");
    if (dragged) {
      const from = points.find((point) => event.timeStamp - point.time < VELOCITY_WINDOW_MS);
      const elapsed = from ? event.timeStamp - from.time : 0;
      const velocity =
        from && elapsed > 0 ? ((from.y - event.clientY) / elapsed) * MS_PER_SECOND : 0;
      setStop(
        context,
        releasedStop(
          sheetStops(innerHeight, coveredHeight(state)),
          heightAt(event.clientY),
          velocity,
        ),
      );
    }
    start = undefined;
  };
  parts.grab.addEventListener("pointerup", release);
  parts.grab.addEventListener("pointercancel", release);
  parts.grab.addEventListener("click", () => {
    if (dragged) {
      dragged = false;
      return;
    }
    setStop(context, state.stop === "full" ? "half" : "full");
  });
}

function watchSplit(context: Context): void {
  const { parts, state } = context;
  const resize = (width: number) => {
    const range = paneWidthRange(innerWidth);
    state.paneWidth = clampPaneWidth(width, range.min, range.max);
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
    if (event.key !== "Escape" || parts.dialog.open || state.stop === "closed") return;
    setStop(context, state.stop === "full" && !context.wide.matches ? "half" : "closed");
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
    history: createBackStop(
      () => close(context),
      () => !wide.matches && context.state.stop !== "closed",
    ),
    connection: createConnection(root, [first, ...codes.slice(1)], {
      isOpen: () => context.state.stop !== "closed",
      isWide: () => wide.matches,
      show: (opener) => show(context, opener),
      // constraint: 枠はエディタを押すと面を広げるよう求める。訪問者が選んだ段ではないので、chosen は変えない
      expand: () => {
        if (wide.matches || context.state.stop === "closed") return;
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
    },
  };
  root.hidden = false;
  nameCodeRegions(codes);
  watchButtons(context);
  watchScroll(context);
  watchGrab(context);
  watchSplit(context);
  const viewport = visualViewport;
  viewport?.addEventListener("resize", () => fitKeyboard(context, viewport));
  viewport?.addEventListener("scroll", () => fitKeyboard(context, viewport));
  document.addEventListener("focusin", () => refitKeyboard(context));
  wide.addEventListener("change", () => {
    render(context);
    context.connection.reconnect();
  });
  addEventListener("resize", () => {
    // constraint: 端末を回すと、innerHeight が visualViewport の知らせより後に変わることがある
    refitKeyboard(context);
    renderSheet(context);
    renderSplit(context);
  });
  render(context);
}
