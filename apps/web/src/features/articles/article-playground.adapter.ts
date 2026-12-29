/**
 * 記事の面（スマホは下から引き上がる面、PC は右の列）と下のバーの操作。
 * 枠とは接続しないので、面の開閉、教材の読み込み、読み進めに合わせた教材の ID の切り替えだけを持つ。
 */
import type { ArticleMessage } from "@fukuemon/playground-project/messages";
import { readThemeChoice, THEME_CHANGE, withThemeParam } from "@fukuemon/ui/color-theme";
import { PLAYGROUND_ORIGIN } from "../../shared/playground-origin";
import {
  clampPaneWidth,
  keyboardHeight,
  paneWidthRange,
  releasedStop,
  sheetStops,
  type SheetStop,
} from "./pane-size.logic";
import {
  followSection,
  readingSection,
  requestSwitch,
  type FrameState,
} from "./section-switch.logic";

/** この位置より上では、バーを縮めない */
const SHRINK_AFTER = 40;
/** これより小さい指の動きは、押した操作とみなす */
const DRAG_SLOP = 8;
/** 矢印キーの 1 回で仕切りを動かす幅 */
const SPLIT_STEP = 40;
/** 百分率と秒の換算 */ const PERCENT = 100;
const MS_PER_SECOND = 1000; /** 離した速さを測る時間の幅 */
const VELOCITY_WINDOW_MS = 90;

type Code = { id: string; name: string; src: string; title: string; element: HTMLElement };

type Parts = {
  root: HTMLElement;
  pane: HTMLElement;
  split: HTMLElement;
  grab: HTMLButtonElement;
  slot: HTMLElement;
  dock: HTMLElement;
  articleButton: HTMLButtonElement;
  codeButton: HTMLButtonElement;
  codeName: HTMLElement;
  dialog: HTMLDialogElement;
};

type State = {
  codes: Code[];
  shown: Code;
  reading: Code;
  frame: HTMLIFrameElement | undefined;
  stop: SheetStop;
  opener: HTMLElement | undefined;
  paneWidth: number | undefined;
  keyboard: number;
};

type Context = { parts: Parts; state: State; wide: MediaQueryList; history: BackStop };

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
    slot: find(root, "[data-frame-slot]"),
    dock: find(root, "[data-dock]"),
    articleButton: find(root, '[data-bar="article"]'),
    codeButton: find(root, '[data-bar="editor"]'),
    codeName: find(root, "[data-code-name]"),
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
  return { id, name: id.split("/").at(-1) ?? id, src, title: title ?? "実行環境", element };
}

const frameState = (state: State): FrameState =>
  state.frame ? { kind: "unconnected" } : { kind: "uncreated" };

const themedSrc = (code: Code) =>
  withThemeParam(code.src, readThemeChoice(document.documentElement));

// constraint: 枠は別の origin で保存した値を読めないので、開いた後に選び直した値はメッセージで渡す
function sendTheme(frame: HTMLIFrameElement): void {
  const theme = readThemeChoice(document.documentElement);
  if (theme === undefined) return;
  const message: ArticleMessage = { type: "set-theme", version: 1, theme };
  frame.contentWindow?.postMessage(message, PLAYGROUND_ORIGIN);
}

function createFrame(parts: Parts, code: Code): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.src = themedSrc(code);
  // constraint: 枠を作ってから受け口が登録されるまでに選び直した値は届かないので、load でも送る
  frame.addEventListener("load", () => sendTheme(frame));
  frame.title = code.title;
  frame.className = "playground-embed-frame";
  // constraint: コードの実行環境は、親のページと iframe の両方が cross-origin isolated のときだけ Node の実行環境を起動する
  frame.allow = "cross-origin-isolated";
  parts.slot.append(frame);
  return frame;
}

/** iframe の src を書き換えると履歴が増え、「戻る」が記事でなく iframe を戻すので、replace で読み替える */
function loadInFrame(context: Context, code: Code): void {
  const { state, parts } = context;
  if (!state.frame) {
    state.frame = createFrame(parts, code);
    state.frame.addEventListener("blur", () => refitKeyboard(context));
  } else {
    state.frame.title = code.title;
    state.frame.contentWindow?.location.replace(themedSrc(code));
  }
  state.shown = code;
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

function renderSheet(context: Context): void {
  const { parts, state, wide } = context;
  if (wide.matches) return;
  const stops = sheetStops(innerHeight, state.keyboard);
  const height = stops[state.stop];
  parts.root.style.setProperty("--sheet-height", `${Math.max(height, stops.half)}px`);
  parts.root.style.setProperty("--sheet-offset", `${Math.max(0, stops.half - height)}px`);
  parts.root.style.setProperty("--sheet-full-ratio", state.stop === "full" ? "1" : "0");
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
  parts.codeButton.setAttribute("aria-pressed", String(open));
  parts.codeName.textContent = state.frame ? state.shown.name : state.reading.name;
  document.documentElement.toggleAttribute("data-article-pane", open);
  setBackgroundInert(parts.root, full);
  back.sync(open && !wide.matches);
  renderSheet(context);
  renderSplit(context);
}

function close(context: Context): void {
  const { parts, state } = context;
  if (state.stop === "closed") return;
  const hadFocus = parts.pane.contains(document.activeElement);
  state.stop = "closed";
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
  render(context);
}

function show(context: Context, opener: HTMLElement): void {
  const { parts, state } = context;
  if (state.stop === "closed") {
    state.opener = opener;
    state.stop = "half";
  }
  delete parts.dock.dataset["small"];
  render(context);
  state.frame?.focus({ preventScroll: true });
}

/** 書き換えを捨てて切り替えるかを確認する。保存できたかは、枠と接続するまで確かめられない */
function confirmDiscard(dialog: HTMLDialogElement): Promise<boolean> {
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "discard"), {
      once: true,
    });
  });
}

async function openCode(context: Context, code: Code, opener: HTMLElement): Promise<void> {
  const { parts, state } = context;
  const action = requestSwitch({
    frame: frameState(state),
    shownId: state.shown.id,
    targetId: code.id,
  });
  if (action === "confirm" && !(await confirmDiscard(parts.dialog))) return;
  if (action !== "open") loadInFrame(context, code);
  show(context, opener);
}

/** 読み進めに合わせて、iframe を作る前だけ開く教材の ID を替える */
function follow(context: Context): void {
  const { state, wide } = context;
  const visible =
    innerHeight - (wide.matches || state.stop === "closed" ? 0 : sheetStops(innerHeight, 0).half);
  const tops = state.codes.map(
    (code) =>
      (code.element.closest(".playground-code") ?? code.element).getBoundingClientRect().top,
  );
  const reading = state.codes[readingSection(tops, visible)];
  if (!reading) return;
  state.reading = reading;
  const action = followSection({
    frame: frameState(state),
    shownId: state.shown.id,
    readingId: reading.id,
  });
  if (action === "select") state.shown = reading;
  if (!state.frame) context.parts.codeName.textContent = reading.name;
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
    start ? start.height + start.y - y : sheetStops(innerHeight, state.keyboard)[state.stop];
  parts.grab.addEventListener("pointerdown", (event) => {
    parts.grab.setPointerCapture(event.pointerId);
    start = { y: event.clientY, height: sheetStops(innerHeight, state.keyboard)[state.stop] };
    points = [{ y: event.clientY, time: event.timeStamp }];
    dragged = false;
  });
  parts.grab.addEventListener("pointermove", (event) => {
    if (!start || (!dragged && Math.abs(event.clientY - start.y) < DRAG_SLOP)) return;
    dragged = true;
    points.push({ y: event.clientY, time: event.timeStamp });
    const stops = sheetStops(innerHeight, state.keyboard);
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
        releasedStop(sheetStops(innerHeight, state.keyboard), heightAt(event.clientY), velocity),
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

/** 画面のキーボードが出たら、面をキーボードの上に寄せ、バーを隠す */
function fitKeyboard(context: Context, viewport: VisualViewport): void {
  const { state, parts } = context;
  const typing = state.stop !== "closed" && document.activeElement === state.frame;
  state.keyboard = typing
    ? keyboardHeight(innerHeight, viewport.height, viewport.offsetTop, viewport.scale)
    : 0;
  if (state.keyboard > 0) parts.root.style.setProperty("--keyboard", `${state.keyboard}px`);
  else parts.root.style.removeProperty("--keyboard");
  parts.root.toggleAttribute("data-typing", state.keyboard > 0);
  renderSheet(context);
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
    if (button && code) void openCode(context, code, button);
  });
  parts.articleButton.addEventListener("click", () => close(context));
  parts.codeButton.addEventListener("click", () => {
    if (state.stop !== "closed") return;
    void openCode(context, state.frame ? state.shown : state.reading, parts.codeButton);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || parts.dialog.open || state.stop === "closed") return;
    setStop(context, state.stop === "full" && !context.wide.matches ? "half" : "closed");
  });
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
    state: {
      codes,
      shown: first,
      reading: first,
      frame: undefined,
      stop: "closed",
      opener: undefined,
      paneWidth: undefined,
      keyboard: 0,
    },
  };
  root.hidden = false;
  document.documentElement.addEventListener(THEME_CHANGE, () => {
    if (context.state.frame) sendTheme(context.state.frame);
  });
  watchButtons(context);
  watchScroll(context);
  watchGrab(context);
  watchSplit(context);
  const viewport = visualViewport;
  viewport?.addEventListener("resize", () => fitKeyboard(context, viewport));
  viewport?.addEventListener("scroll", () => fitKeyboard(context, viewport));
  document.addEventListener("focusin", () => refitKeyboard(context));
  wide.addEventListener("change", () => render(context));
  addEventListener("resize", () => {
    renderSheet(context);
    renderSplit(context);
  });
  render(context);
}
