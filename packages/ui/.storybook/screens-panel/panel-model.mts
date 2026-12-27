/**
 * 仕様パネルのデータの型と、表示の計算の雛形。絞り込み、写っている状態、番号を出す要素、画像の上の当たり判定を、DOM と React を使わずに持つ。
 *
 * 利用者のリポジトリへ manager.tsx と一緒に写す。`panel.json` の形は build-screen-spec.mts の `PanelPayload` の、パネルが読む部分である。
 */
import type { ScreenKind } from "./selection.mts";

/** 画像の上の要素の枠。`[x, y, 幅, 高さ]` を撮影の画面の px で持つ。 */
export type Bounds = [number, number, number, number];

/** 1 つの状態と viewport の画像。 */
export type Snapshot = { imageSrc: string; viewport: { name: string; width: number; height: number }; bounds: Record<string, Bounds> };

/** 操作の 1 つの動き。 */
export type ActionStep =
  | { type: "api"; api: { rawRef: string } }
  | { type: "transition"; transition: { targetScreenId: string; targetStateId?: string } }
  | { type: "open-dialog"; dialog: { dialogId: string } }
  | { type: "close-dialog" }
  | { type: "go-back" }
  | { type: "set-state"; stateChange: { stateId: string } }
  | { type: "note"; text: string };

/** 構成要素の 1 行。 */
export type PanelElement = {
  name: string;
  number: string;
  parent?: string;
  kind: string;
  component?: string;
  testid?: string;
  overview: string[];
  valueSources?: string[];
  visibilityConditions: string[];
  enabledConditions: string[];
  inputConditions: string[];
  operations: { trigger: string; actions: ActionStep[] }[];
};

/** 1 画面。`source` は手元用の panel.json だけが持つ。 */
export type PanelScreen = {
  id: string;
  title: string;
  kind: ScreenKind;
  filePath: string;
  states: { id: string; label: string }[];
  elements: PanelElement[];
  snapshots: Record<string, Record<string, Snapshot>>;
  source?: { sha256: string; elements: Record<string, { row: number; detail?: number }> };
};

/** `panel.json` の全体。 */
export type PanelData = { mode: "shared" | "local"; viewportOrder: string[]; screens: PanelScreen[] };

/** 一覧と画像の番号の絞り込み。`kinds` が空なら種別で絞らない。 */
export type Filter = { query: string; kinds: readonly string[]; onlyShown: boolean };

/** 絞り込みをしていない状態。 */
export const NO_FILTER: Filter = { query: "", kinds: [], onlyShown: false };

/** 番号を置く要素。`x`、`y`、`width`、`height` は枠を画像の表示の px で持つ。`parent` は親の構成要素の名前。 */
export type MarkerTarget = { name: string; number: string; parent?: string; x: number; y: number; width: number; height: number };

/** 番号の場所。`numbered` が false の要素は、ふだんは番号を出さず、指すか選んだときだけこの場所に出す。 */
export type Marker = { name: string; number: string; left: number; top: number; width: number; numbered: boolean };

/** 本文の一部。`code` はバッククォートで囲んだ語。`start` は元の文の中の位置で、一覧の鍵に使える。 */
export type InlinePart = { kind: "text" | "code"; text: string; start: number };

/** 番号の丸の高さと、2 桁までの幅（px）。押す所を 24px 以上にする。 */
export const MARKER_SIZE = 24;
const EXTRA_DIGIT_WIDTH = 7;
const SHORT_NUMBER_LENGTH = 2;
/** 番号を、枠の角から外へ出す量（px）。 */
const MARKER_OFFSET = 4;

/**
 * `panel.json` として読んだ値が、パネルの読める形かを確かめる。
 *
 * @param value - JSON として読んだ値
 * @returns 画面の一覧と viewport の順を持てば true
 * @example
 * isPanelData({ mode: "shared", viewportOrder: [], screens: [] }); // => true
 */
export function isPanelData(value: unknown): value is PanelData {
  return (
    typeof value === "object" &&
    value !== null &&
    "screens" in value &&
    Array.isArray(value.screens) &&
    "viewportOrder" in value &&
    Array.isArray(value.viewportOrder)
  );
}

/**
 * 構成要素を `<番号> <名前>` の文言にする。画面に無い名前はそのまま返す。
 *
 * @param screen - 画面
 * @param name - 構成要素の名前
 * @returns 番号を付けた名前
 * @example
 * labelOf(screen, "「登録する」ボタン"); // => "3 「登録する」ボタン"
 */
export function labelOf(screen: Pick<PanelScreen, "elements">, name: string): string {
  const element = screen.elements.find((item) => item.name === name);
  return element === undefined ? name : `${element.number} ${element.name}`;
}

/**
 * 絞り込みの欄、種別、「写っているものだけ」に当たる構成要素を、表の順で返す。
 * 欄の文字は、番号、名前、要素 ID、仕様の文のどれかに、大文字と小文字を区別せずに含まれれば当たる。
 *
 * @param elements - 画面の構成要素
 * @param filter - 絞り込み
 * @param bounds - 出している画像の枠。画像が無ければ `undefined` で、`onlyShown` は働かない
 * @returns 当たる構成要素
 * @example
 * filterElements(screen.elements, { query: "登録", kinds: ["操作"], onlyShown: false }, snapshot.bounds);
 */
export function filterElements(elements: readonly PanelElement[], filter: Filter, bounds: Record<string, Bounds> | undefined): PanelElement[] {
  const query = filter.query.trim().toLowerCase();
  return elements.filter(
    (element) =>
      (filter.kinds.length === 0 || filter.kinds.includes(element.kind)) &&
      (!filter.onlyShown || bounds === undefined || bounds[element.name] !== undefined) &&
      (query === "" || searchText(element).includes(query)),
  );
}

function searchText(element: PanelElement): string {
  return [
    element.number,
    element.name,
    element.testid ?? "",
    ...element.overview,
    ...(element.valueSources ?? []),
    ...element.visibilityConditions,
    ...element.enabledConditions,
    ...element.inputConditions,
    ...element.operations.map((operation) => operation.trigger),
  ]
    .join("\n")
    .toLowerCase();
}

/**
 * 構成要素がどれかの viewport の画像に写っている状態を、状態の並びで返す。
 *
 * @param screen - 画面
 * @param name - 構成要素の名前
 * @returns 写っている状態
 * @example
 * statesShowing(screen, "利用者が無いことの文"); // => [{ id: "empty", label: "空表示" }]
 */
export function statesShowing(screen: Pick<PanelScreen, "states" | "snapshots">, name: string): PanelScreen["states"] {
  return screen.states.filter((state) => Object.values(screen.snapshots[state.id] ?? {}).some((snapshot) => snapshot.bounds[name] !== undefined));
}

/**
 * 要素が写っている画像の viewport を返す。今の viewport に写っていれば変えない。
 *
 * @param byViewport - 1 つの状態の、viewport ごとの画像
 * @param order - viewport を選ぶ順
 * @param name - 構成要素の名前
 * @param current - 今の viewport
 * @returns 写っている viewport。どれにも写っていなければ `undefined`
 * @example
 * viewportShowing(screen.snapshots["error"] ?? {}, ["desktop", "mobile"], "取得の失敗の文", "desktop"); // => "mobile"
 */
export function viewportShowing(byViewport: Record<string, Snapshot>, order: readonly string[], name: string, current: string | undefined): string | undefined {
  const shows = (viewport: string): boolean => byViewport[viewport]?.bounds[name] !== undefined;
  return current !== undefined && shows(current) ? current : order.find(shows);
}

/**
 * 番号の丸を要素の枠の角に置き、番号を出すかを決める。丸は自分の枠の角から離さない。
 * 離れた場所の番号は、どの要素のものか分からず、画像も隠すためである。
 *
 * - 親を持たない要素は、左上、右上、左下、右下の順に、先に番号を出した丸と重ならない角を使う。
 * - 親を持つ要素は左上と右上だけを順に使い、丸が同じ親の別の子の枠にも重ならないときに番号を出す。表のように詰まって並ぶ子の番号が、隣の文字を隠すためである。
 *   丸が枠の左右の外へ出る幅は、横に接する列の番号を残すために、別の子との重なりに数えない。
 *
 * 番号を出せない要素の場所は、左上にする。
 *
 * @param targets - 番号を置く要素。先の要素ほど番号を出す
 * @param canvas - 画像の表示の大きさ（px）
 * @returns 番号の場所と、番号を出すか。`targets` と同じ順
 * @example
 * const box = { x: 0, y: 0, width: 100, height: 40 };
 * placeMarkers([{ name: "A", number: "1", ...box }, { name: "B", number: "2", ...box }], { width: 200, height: 100 });
 * // => [{ name: "A", number: "1", left: 0, top: 0, width: 24, numbered: true }, { name: "B", number: "2", left: 80, top: 0, width: 24, numbered: true }]
 */
export function placeMarkers(targets: readonly MarkerTarget[], canvas: { width: number; height: number }): Marker[] {
  const placed: Marker[] = [];
  for (const target of targets) {
    const [first, second, ...others] = cornersOf(target, canvas);
    const siblings = target.parent === undefined ? [] : targets.filter((other) => other.parent === target.parent && other.name !== target.name);
    const free = (target.parent === undefined ? [first, second, ...others] : [first, second]).find(
      // constraint: 表の列のように横に接する子は、丸が枠の左右の外へ出る分まで比べると、隣の子の枠に必ず重なる
      (spot) => !placed.some((other) => other.numbered && overlaps(spot, markerRect(other))) && !siblings.some((other) => overlaps(withoutSideOutset(spot, target), other)),
    );
    const { x: left, y: top, width } = free ?? first;
    placed.push({ name: target.name, number: target.number, left, top, width, numbered: free !== undefined });
  }
  return placed;
}

type Rect = { x: number; y: number; width: number; height: number };

/** 左上、右上、左下、右下の順の、丸の四角。 */
function cornersOf(target: MarkerTarget, canvas: { width: number; height: number }): [Rect, Rect, ...Rect[]] {
  const width = MARKER_SIZE + Math.max(0, target.number.length - SHORT_NUMBER_LENGTH) * EXTRA_DIGIT_WIDTH;
  const at = (x: number, y: number): Rect => ({
    x: clamp(x, Math.max(0, canvas.width - width)),
    y: clamp(y, Math.max(0, canvas.height - MARKER_SIZE)),
    width,
    height: MARKER_SIZE,
  });
  const left = target.x - MARKER_OFFSET;
  const right = target.x + target.width - width + MARKER_OFFSET;
  const top = target.y - MARKER_OFFSET;
  const bottom = target.y + target.height - MARKER_SIZE + MARKER_OFFSET;
  return [at(left, top), at(right, top), at(left, bottom), at(right, bottom)];
}

/** 丸の四角から、自分の枠の左右の外へ出る幅を、片側 `MARKER_OFFSET` まで除いた四角。 */
function withoutSideOutset(spot: Rect, target: MarkerTarget): Rect {
  const left = clamp(target.x - spot.x, MARKER_OFFSET);
  const right = clamp(spot.x + spot.width - (target.x + target.width), MARKER_OFFSET);
  return { ...spot, x: spot.x + left, width: spot.width - left - right };
}

function markerRect({ left, top, width }: Marker): Rect {
  return { x: left, y: top, width, height: MARKER_SIZE };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

/**
 * 画像の上の点を含む枠のうち、面積が最も小さい要素の名前を返す。
 *
 * @param bounds - 画像の枠
 * @param names - 当てる要素の名前
 * @param point - 撮影の画面の px の点
 * @returns 当たった要素の名前。どれにも当たらなければ `undefined`
 * @example
 * hitElement({ form: [0, 0, 100, 100], submit: [10, 10, 20, 20] }, ["form", "submit"], { x: 15, y: 15 }); // => "submit"
 */
export function hitElement(bounds: Record<string, Bounds>, names: readonly string[], point: { x: number; y: number }): string | undefined {
  let found: { name: string; area: number } | undefined;
  for (const name of names) {
    const box = bounds[name];
    if (box === undefined) continue;
    const [x, y, width, height] = box;
    if (point.x < x || point.x > x + width || point.y < y || point.y > y + height) continue;
    if (found === undefined || width * height < found.area) found = { name, area: width * height };
  }
  return found?.name;
}

/**
 * 仕様の文を、地の文とバッククォートで囲んだ語に分ける。Markdown のリンクは文言だけにする。
 *
 * @param text - 仕様の文
 * @returns 文の順の部分
 * @example
 * splitInline("状態 `form` のとき"); // => [{ kind: "text", text: "状態 ", start: 0 }, { kind: "code", text: "form", start: 3 }, ...]
 */
export function splitInline(text: string): InlinePart[] {
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  const parts: InlinePart[] = [];
  let end = 0;
  for (const match of plain.matchAll(/`([^`]+)`/g)) {
    if (match.index > end) parts.push({ kind: "text", text: plain.slice(end, match.index), start: end });
    parts.push({ kind: "code", text: match[1] ?? "", start: match.index });
    end = match.index + match[0].length;
  }
  if (end < plain.length) parts.push({ kind: "text", text: plain.slice(end), start: end });
  return parts;
}

/**
 * 同じ中身が何度も出る並びに、重ならない鍵を付ける。中身に、それまでに出た回数を足す。
 *
 * @param items - 並び
 * @param idOf - 項目の中身を文字列にする関数
 * @returns 項目と鍵の組
 * @example
 * withOccurrenceKeys(["a", "a"], (line) => line); // => [{ item: "a", key: "a#0" }, { item: "a", key: "a#1" }]
 */
export function withOccurrenceKeys<T>(items: readonly T[], idOf: (item: T) => string): { item: T; key: string }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const id = idOf(item);
    const count = seen.get(id) ?? 0;
    seen.set(id, count + 1);
    return { item, key: `${id}#${String(count)}` };
  });
}

/**
 * 矢印、Home、End で移る先の位置を返す。端では止まる。
 *
 * @param key - 押したキー
 * @param index - 今の位置
 * @param length - 項目の数
 * @param horizontal - 左右の矢印でも移るなら true
 * @returns 移る先の位置。移動のキーでなければ `undefined`
 * @example
 * nextIndex("ArrowDown", 0, 3, false); // => 1
 */
export function nextIndex(key: string, index: number, length: number, horizontal: boolean): number | undefined {
  const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: length - 1 };
  if (horizontal) {
    moves["ArrowRight"] = index + 1;
    moves["ArrowLeft"] = index - 1;
  }
  const next = moves[key];
  return next === undefined ? undefined : clamp(next, length - 1);
}
