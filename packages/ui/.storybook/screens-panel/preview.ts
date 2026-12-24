/**
 * Storybook の仕様パネルの、プレビューの側の雛形。Story の中でクリックした要素から構成要素の表の行を選び、パネルへ送る。
 *
 * 利用者のリポジトリ（例: `.storybook/screens-panel/preview.ts`）へ selection.mts、element-geometry.mts と `../playwright/element-locators.mts` と一緒に写し、
 * `.storybook/preview.ts` で `screensPanelDecorator` を decorators に足し、`installScreensPanel()` を 1 度呼ぶ。
 *
 * - decorator は今の Story の ID を覚えるだけで、DOM を変えない。撮影の画像が変わらないようにするため。
 * - パネルが選択のモードにしたときだけ、全面を覆う透明の層を置く。クリックは層が受けるので、試作のクリックの処理は動かない。
 *   層の下の要素は `document.elementsFromPoint` で取るので、無効なボタンも選べる。
 * - ロールと文言の探し方は、撮影のヘルパーの Playwright の探し方を DOM で近似する。名前は前後の空白を除き、空白の続きを 1 つにして完全一致で比べる。
 *   要素 ID か `data-element` で引ける要素は、近似に頼らない。
 */
import { addons } from "storybook/preview-api";
import {
  PANEL_EVENTS,
  acceptsMode,
  nodesOf,
  pickSelection,
  resolveRows,
  type ModeMessage,
  type SelectedMessage,
  type SelectionDom,
  type SelectorStrategy,
} from "./selection.mts";
import { DIALOG_SELECTOR } from "../playwright/element-locators.mts";
import { clipBox, readGeometry } from "./element-geometry.mts";

const LAYER_ID = "screens-panel-layer";
const LAYER_Z_INDEX = "2147483647";
const OUTLINE_COLOR = "#e11d48";

const ROLE_SELECTORS: Record<string, string> = {
  button: 'button, [role="button"], input[type="button"], input[type="submit"]',
  link: 'a[href], [role="link"]',
  searchbox: 'input[type="search"], [role="searchbox"]',
  textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="password"], textarea, [role="textbox"]',
  combobox: 'select, [role="combobox"]',
  table: 'table, [role="table"]',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
};

let currentStoryId: string | undefined;
let currentMode: ModeMessage | undefined;

/**
 * 今の Story の ID を覚える decorator。Story の描画には手を入れない。
 * Story が変わったら、前の Story の選択の層を外す。
 * 描画のフレームワークの型を import しないので、どのフレームワークの Storybook の decorators にも渡せる。
 *
 * @param storyFn - Story を描く関数
 * @param context - Story の ID を持つ文脈
 * @returns `storyFn` の戻り値そのまま
 */
export function screensPanelDecorator<T>(storyFn: () => T, context: { id: string }): T {
  if (currentStoryId !== context.id) {
    currentStoryId = context.id;
    currentMode = undefined;
    removeLayer();
  }
  return storyFn();
}

/**
 * パネルからの選択のモードの通知を受ける。`.storybook/preview.ts` から 1 度だけ呼ぶ。
 *
 * @example
 * installScreensPanel();
 */
export function installScreensPanel(): void {
  const channel = addons.getChannel();
  channel.on(PANEL_EVENTS.mode, (message: unknown) => {
    if (!acceptsMode(currentStoryId, message)) return;
    currentMode = message;
    if (message.selecting) showLayer();
    else removeLayer();
  });
}

function showLayer(): void {
  if (document.getElementById(LAYER_ID) !== null) return;
  const layer = document.createElement("div");
  layer.id = LAYER_ID;
  Object.assign(layer.style, { position: "fixed", inset: "0", zIndex: LAYER_Z_INDEX, cursor: "crosshair", background: "transparent" });
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "dblclick", "contextmenu"]) {
    layer.addEventListener(type, stopEvent);
  }
  layer.addEventListener("click", onLayerClick);
  document.body.append(layer);
}

function removeLayer(): void {
  document.getElementById(LAYER_ID)?.remove();
}

function stopEvent(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

function onLayerClick(event: MouseEvent): void {
  stopEvent(event);
  const mode = currentMode;
  const layer = document.getElementById(LAYER_ID);
  if (mode === undefined || currentStoryId === undefined || layer === null) return;

  const target = document.elementsFromPoint(event.clientX, event.clientY).find((element) => !layer.contains(element));
  const path: Element[] = [];
  for (let node: Element | null = target ?? null; node !== null; node = node.parentElement) path.push(node);

  const rows = resolveRows(browserDom, mode.elements, mode.screenKind);
  const result = pickSelection(path, rows);
  const outlined =
    result.kind === "found" || result.kind === "ambiguous" ? nodesOf(rows.get(result.name)) : target !== undefined ? [target] : [];
  drawOutlines(layer, outlined);

  const message: SelectedMessage = { storyId: currentStoryId, result };
  addons.getChannel().emit(PANEL_EVENTS.selected, message);
}

function drawOutlines(layer: HTMLElement, nodes: readonly Element[]): void {
  layer.replaceChildren();
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    const box = document.createElement("div");
    box.dataset["screensPanelOutline"] = "";
    Object.assign(box.style, {
      position: "fixed",
      left: `${String(rect.left)}px`,
      top: `${String(rect.top)}px`,
      width: `${String(rect.width)}px`,
      height: `${String(rect.height)}px`,
      outline: `2px solid ${OUTLINE_COLOR}`,
      pointerEvents: "none",
    });
    layer.append(box);
  }
}

/** 実際の DOM で、行の探し方を当てる。見えている要素だけを文書の順で返す。 */
const browserDom: SelectionDom<Element> = {
  query(strategy, within) {
    return queryStrategy(within ?? document, strategy).filter(isVisible);
  },
  exists(selector, within) {
    return (within ?? document).querySelector(selector) !== null;
  },
  isInView(element) {
    const { box, clips } = readGeometry(element);
    return clipBox(box, clips) !== null;
  },
  visibleDialogs() {
    return [...document.querySelectorAll(DIALOG_SELECTOR)].filter(isVisible);
  },
};

function queryStrategy(root: ParentNode, strategy: SelectorStrategy): Element[] {
  switch (strategy.by) {
    case "css":
      return [...root.querySelectorAll(strategy.selector)];
    case "role": {
      const candidates = [...root.querySelectorAll(ROLE_SELECTORS[strategy.role] ?? "")];
      const { name } = strategy;
      return name === undefined ? candidates : candidates.filter((element) => sameText(accessibleName(element), name));
    }
    case "label":
      return [...root.querySelectorAll("input, textarea, select")].filter((element) => sameText(accessibleName(element), strategy.text));
    case "placeholder":
      return [...root.querySelectorAll("[placeholder]")].filter((element) => sameText(element.getAttribute("placeholder") ?? "", strategy.text));
    case "text":
      return innermostWithText(root, strategy.text);
  }
}

/** 名前の近似。aria-label、aria-labelledby、包む label か for の label、文字の順に見る。 */
function accessibleName(element: Element): string {
  const ariaLabel = element.getAttribute("aria-label");
  if (ariaLabel !== null) return ariaLabel;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy !== null) {
    return labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  }
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
    return [...(element.labels ?? [])].map((label) => label.textContent).join(" ");
  }
  return element.textContent;
}

function innermostWithText(root: ParentNode, text: string): Element[] {
  const matches = [...root.querySelectorAll("*")].filter((element) => sameText(element.textContent, text));
  return matches.filter((element) => !matches.some((other) => other !== element && element.contains(other)));
}

/** Playwright の `exact: true` の近似。前後の空白を除き、空白の続きを 1 つにして、大文字と小文字を区別して比べる。 */
function sameText(value: string, text: string): boolean {
  return normalizeSpace(value) === normalizeSpace(text);
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isVisible(element: Element): boolean {
  if (element.getClientRects().length === 0) return false;
  return getComputedStyle(element).visibility !== "hidden";
}
