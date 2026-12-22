/**
 * Playwright の Page（カタログの Story か、モックの E2E の画面）から、
 * 画面仕様のビューアーが読むスナップショット（PNG と、要素の座標の `.bounds.json`）を撮るヘルパーの雛形。
 *
 * 利用者のリポジトリ（例: `e2e/helpers/capture-screen-snapshots.mts`）へ、`element-locators.mts`、`screen-frontmatter.mts` と一緒に写して使う。
 * `@playwright/test` は import せず、使う `Page` と `Locator` のメソッドだけを構造の型で書く。
 * Playwright の `Page` をそのまま渡せる。
 *
 * 構成要素の探し方（探し方の本体は `element-locators.mts` にあり、一緒に写す）:
 *   0. 画面の Markdown の `kind` が `dialog` のときだけ、見えているダイアログ（`role="dialog"` か開いた `<dialog>`）が 1 つあれば、
 *      1 から 3 の探し方は全てその中だけで探す。`kind` が `screen` の状態では、ダイアログが開いていても範囲を限らない。
 *      見えているダイアログが 2 つ以上なら、どこで探すかを決められないので撮影を止める。
 *      `kind` を決められないとき（`markdownPath` も `screenKind` も無い、`kind` が読めない、`screen` と `dialog` 以外の値、渡した `screenKind` が `kind` と違う）も撮影を止める
 *   1. `## 構成要素` の表の要素 ID（data-testid）の列に値がある要素は、`[data-testid="<testid>"]` だけで探す。ロールと文言には落とさない
 *   2. 要素 ID の列が空の要素（実装の前の画面か、種別が表示の行）は、モックの `[data-element="<構成要素名>"]` を先に探す。
 *      `data-element` が DOM にあれば、見えていなくても、ロールと文言には落とさない。
 *      DOM に無ければ、要素の名前と種別から推したロールと文言で、名前を完全一致で探す
 *   3. 探し方ごとに、見えている一致を数える。1 件ならその座標を使い、0 件なら次の探し方へ進む。
 *      2 件以上なら次へ進まず、曖昧として撮影を止める。
 *      ただし、動的な部分（`{id}`）を持つ要素 ID は、表の 1 行が同じ種類の要素の並びを表すので、2 件以上なら DOM の順で先頭の要素を使う
 *   4. どの探し方でも見つからない要素は、`absent`（その状態で出ないはずの要素）にあれば `bounds` に入れず、戻り値の `missing` に名前を入れる。
 *      `absent` に無い要素が見つからないとき、`absent` の要素が出ているとき、`absent` に表に無い名前があるときは、撮影を止める
 *   5. 要素を探す途中で Playwright が例外を投げたら、状態と要素名を付けて撮影を止める
 *
 * 撮影を止めるときは、PNG と `.bounds.json` を書かずに `ScreenSnapshotError` を投げる。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DIALOG_SELECTOR,
  buildCandidateLocators,
  type ScreenElementSelectorSpec,
  type SnapshotLocator,
  type SnapshotScope,
  isDynamicTestId,
  toDataElementSelector,
  toTestIdSelector,
} from "./element-locators.ts";
import { readFrontmatterKind } from "./screen-frontmatter.ts";

export { readScreenHarness } from "./screen-harness.ts";

export {
  DIALOG_SELECTOR,
  buildCandidateLocators,
  buildRoleLocators,
  toTestIdSelector,
  type ScreenElementSelectorSpec,
  type SnapshotBoundingBox,
  type SnapshotLocator,
  type SnapshotRole,
  type SnapshotScope,
} from "./element-locators.ts";

/** 撮るビューポートの名前と寸法。 */
export type SnapshotViewportOption = {
  name: string;
  width: number;
  height: number;
};

/** ヘルパーが使う Playwright の `Page` のメソッド。 */
export type SnapshotPage = {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  screenshot(options: { path: string; fullPage: boolean }): Promise<unknown>;
} & SnapshotScope;

/** 画面の種別。`dialog` のときだけ、表示されているダイアログの中で要素を探す。 */
export type ScreenKind = "screen" | "dialog";

/**
 * `captureScreenSnapshot` に渡すもの。`elements` を省くと `markdownPath` の表から読む。
 * `screenKind` は画面の Markdown の frontmatter の `kind`。`markdownPath` を渡すときは省ける。`markdownPath` を渡すと、`screenKind` の有無によらず frontmatter から仕様の解析と同じ読み方で `kind` を読んで確かめる。
 * `markdownPath` を渡さずに `elements` だけを渡すときは、`screenKind` を必ず渡す。
 * `markdownPath` も `screenKind` も無いとき、`kind` が読めないとき、`screen` と `dialog` 以外の値のとき、`markdownPath` と一緒に渡した `screenKind` が `kind` と違うときは、撮影を止める。
 * `absent` は、その状態で出ないはずの要素の名前。出ないはずの要素が無い状態でも、空の配列を渡す。
 */
export type CaptureScreenSnapshotOptions = {
  screenId: string;
  stateId: string;
  viewport: SnapshotViewportOption;
  snapshotsDir: string;
  absent: readonly string[];
} & (
  | {
      markdownPath: string;
      elements?: readonly ScreenElementSelectorSpec[];
      screenKind?: ScreenKind;
    }
  | {
      markdownPath?: undefined;
      elements: readonly ScreenElementSelectorSpec[];
      screenKind: ScreenKind;
    }
);

/**
 * 撮影を止めた理由。要素ごとに、見えている一致の件数を持つ。
 * `unknown-absent` は `absent` に構成要素の表に無い名前があったとき、`error` は探す途中で例外が出たとき、`scope` は `kind` が `dialog` の画面で見えているダイアログが 0 件か 2 つ以上あるか、ダイアログを探す途中で例外が出たときに使う。
 * `kind` は画面の種別を決められないときに使う。
 */
export type SnapshotElementProblem = {
  name: string;
  count: number;
  reason: "ambiguous" | "missing" | "unexpected" | "unknown-absent" | "error" | "scope" | "kind";
  detail?: string;
};

/** 撮影を止めたときに投げる誤り。PNG と `.bounds.json` は書かない。`isScreenSnapshotError` で見分ける。 */
export type ScreenSnapshotError = Error & {
  readonly name: "ScreenSnapshotError";
  readonly screenId: string;
  readonly stateId: string;
  readonly viewportName: string;
  readonly problems: readonly SnapshotElementProblem[];
};

/**
 * 撮影を止めた誤りを作る。誤りの文は、画面、状態、幅と、要素ごとの理由を示す。
 *
 * @param screenId - 画面 ID
 * @param stateId - 状態 ID
 * @param viewportName - 幅の名前
 * @param problems - 撮影を止めた要素と理由
 * @returns `throw` に渡す誤り
 * @example
 * throw createScreenSnapshotError("user-list", "empty", "desktop", [{ name: "利用者テーブル", count: 1, reason: "unexpected" }]);
 */
export function createScreenSnapshotError(
  screenId: string,
  stateId: string,
  viewportName: string,
  problems: readonly SnapshotElementProblem[],
): ScreenSnapshotError {
  const lines = problems.map((p) => `  - ${p.name}: ${describeProblem(p)}`);
  const error = new Error(
    [`${screenId} の状態 ${stateId}（${viewportName}）を撮らなかった`, ...lines].join("\n"),
  );
  return Object.assign(error, {
    name: "ScreenSnapshotError" as const,
    screenId,
    stateId,
    viewportName,
    problems,
  });
}

/**
 * 値が `createScreenSnapshotError` で作った誤りかを見分ける。
 *
 * @param value - `catch` で受けた値
 * @returns 撮影を止めた誤りなら true
 * @example
 * isScreenSnapshotError(createScreenSnapshotError("user-list", "empty", "desktop", []));
 * // => true
 */
export function isScreenSnapshotError(value: unknown): value is ScreenSnapshotError {
  return value instanceof Error && value.name === "ScreenSnapshotError" && "problems" in value;
}

function describeProblem(problem: SnapshotElementProblem): string {
  switch (problem.reason) {
    case "ambiguous":
      return `候補が ${String(problem.count)} 件ある。data-element か要素 ID で 1 件に絞る`;
    case "missing":
      return "見えている要素が 0 件。状態か探し方を確かめる";
    case "unexpected":
      return `この状態で出ないはずの要素が ${String(problem.count)} 件出ている`;
    case "unknown-absent":
      return "absent に渡した名前が構成要素の表に無い";
    case "error":
      return `要素を探す途中で例外が出た（${problem.detail ?? "詳細なし"}）`;
    case "scope":
      return `探す範囲を決められない（${problem.detail ?? "詳細なし"}）`;
    case "kind":
      return `画面の種別を決められない（${problem.detail ?? "詳細なし"}）`;
  }
}

/** 要素の座標。`[x, y, 幅, 高さ]` の整数。 */
export type SnapshotRect = [number, number, number, number];

/** 撮った結果。`missing` は、`absent` に渡した要素のうち、見つからなかったか見えなかった要素の名前。 */
export type CapturedScreenSnapshot = {
  pngPath: string;
  boundsPath: string;
  viewport: SnapshotViewportOption;
  bounds: Record<string, SnapshotRect>;
  missing: string[];
};

const ELEMENT_TABLE_COLUMNS = 3;
const JSON_INDENT = 2;

/**
 * 画面仕様の Markdown から、`## 構成要素` の 3 列の表（構成要素 | 種別 | 要素 ID（data-testid））を読む。
 *
 * @param markdown - 画面仕様の Markdown の全文
 * @returns 構成要素の探し方の配列。表が無ければ空の配列
 * @example
 * parseElementsFromScreenMarkdown("## 構成要素\n\n| 構成要素 | 種別 | 要素 ID（data-testid） |\n| --- | --- | --- |\n| 検索欄 | 入力 | `list-search` |\n");
 * // => [{ name: "検索欄", kind: "入力", testid: "list-search" }]
 */
export function parseElementsFromScreenMarkdown(markdown: string): ScreenElementSelectorSpec[] {
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  let inElementsSection = false;
  let headerSeen = false;
  let separatorSeen = false;
  const result: ScreenElementSelectorSpec[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const h2 = /^##\s+(.+?)\s*$/.exec(trimmed);
    if (h2 !== null) {
      inElementsSection = h2[1] === "構成要素";
      headerSeen = false;
      separatorSeen = false;
      continue;
    }
    if (!inElementsSection || !trimmed.startsWith("|") || !trimmed.endsWith("|")) {
      continue;
    }
    const cells = trimmed
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim());
    if (cells.length < ELEMENT_TABLE_COLUMNS) continue;

    if (!headerSeen) {
      headerSeen = true;
      continue;
    }
    if (!separatorSeen && cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      separatorSeen = true;
      continue;
    }

    const name = cells[0] ?? "";
    const kind = cells[1] ?? "";
    const rawTestId = (cells[2] ?? "").replace(/^`|`$/g, "").trim();
    if (name.length === 0) continue;
    result.push({
      name,
      kind,
      ...(rawTestId.length > 0 ? { testid: rawTestId } : {}),
    });
  }

  return result;
}

/**
 * Page のビューポートを整え、PNG と `.bounds.json` を `<snapshotsDir>/<screenId>/<stateId>.<viewport>.*` に書き出す。
 *
 * `absent` に無い要素が見つからないとき、`absent` の要素が出ているとき、`absent` に表に無い名前があるとき、
 * 候補が 2 件以上ある要素があるとき、探す途中で例外が出たとき、探す範囲のダイアログを 1 つに決められないとき、画面の種別を決められないときに撮影を止める。
 *
 * @param page - 表示の状態を整えた後の Playwright の Page
 * @param options - 画面 ID、状態 ID、ビューポート、出力先、構成要素か Markdown のパス、その状態で出ないはずの要素
 * @returns 書き出したファイルのパス、撮れた座標、見つからなかった要素の名前
 * @throws {ScreenSnapshotError} 撮影を止めたとき。PNG と `.bounds.json` は書かない
 * @example
 * const result = await captureScreenSnapshot(page, {
 *   screenId: "user-list",
 *   stateId: "initial",
 *   viewport: { name: "xl", width: 1440, height: 900 },
 *   snapshotsDir: "docs/screens/_snapshots",
 *   markdownPath: "docs/screens/users/user-list.md",
 *   absent: ["空の状態のメッセージ"],
 * });
 * expect(result.missing).toEqual(["空の状態のメッセージ"]);
 */
export async function captureScreenSnapshot(
  page: SnapshotPage,
  options: CaptureScreenSnapshotOptions,
): Promise<CapturedScreenSnapshot> {
  const { screenId, stateId, viewport, snapshotsDir } = options;
  const markdown =
    options.markdownPath === undefined ? undefined : readFileSync(options.markdownPath, "utf8");
  const resolvedKind = resolveScreenKind(options.screenKind, markdown);
  if (resolvedKind.kind === "error") {
    throw createScreenSnapshotError(screenId, stateId, viewport.name, [
      { name: "kind", count: 0, reason: "kind", detail: resolvedKind.detail },
    ]);
  }
  const screenKind = resolvedKind.screenKind;
  await page.setViewportSize({ width: viewport.width, height: viewport.height });

  const elements =
    options.elements ?? (markdown === undefined ? [] : parseElementsFromScreenMarkdown(markdown));

  const bounds: Record<string, SnapshotRect> = {};
  const missing: string[] = [];
  const problems: SnapshotElementProblem[] = [];
  const absent = new Set(options.absent);
  const names = new Set(elements.map((element) => element.name));
  for (const name of absent) {
    if (!names.has(name)) problems.push({ name, count: 0, reason: "unknown-absent" });
  }
  const scope: ScopeMatch =
    screenKind === "dialog" ? await findDialogScope(page) : { kind: "scope", scope: page };
  if (scope.kind === "error") {
    problems.push({ name: "ダイアログ", count: 0, reason: "scope", detail: scope.detail });
  }
  const searchScope = scope.kind === "scope" ? scope.scope : page;
  for (const element of scope.kind === "error" ? [] : elements) {
    const match = await resolveElementBounds(
      searchScope,
      element,
      screenKind === "dialog",
      viewport,
    );
    const expectedAbsent = absent.has(element.name);
    if (match.kind === "error") {
      problems.push({ name: element.name, count: 0, reason: "error", detail: match.detail });
    } else if (match.kind === "ambiguous") {
      problems.push({
        name: element.name,
        count: match.count,
        reason: expectedAbsent ? "unexpected" : "ambiguous",
      });
    } else if (match.kind === "missing") {
      if (expectedAbsent) missing.push(element.name);
      else problems.push({ name: element.name, count: 0, reason: "missing" });
    } else if (expectedAbsent) {
      problems.push({ name: element.name, count: 1, reason: "unexpected" });
    } else {
      bounds[element.name] = match.rect;
    }
  }
  if (problems.length > 0) {
    throw createScreenSnapshotError(screenId, stateId, viewport.name, problems);
  }

  const outDir = join(snapshotsDir, screenId);
  mkdirSync(outDir, { recursive: true });
  const stem = `${stateId}.${viewport.name}`;
  const pngPath = join(outDir, `${stem}.png`);
  const boundsPath = join(outDir, `${stem}.bounds.json`);

  await page.screenshot({ path: pngPath, fullPage: false });

  const payload = {
    viewport: {
      name: viewport.name,
      width: viewport.width,
      height: viewport.height,
    },
    bounds,
  };
  writeFileSync(boundsPath, `${JSON.stringify(payload, null, JSON_INDENT)}\n`, "utf8");

  return { pngPath, boundsPath, viewport, bounds, missing };
}

type ElementMatch =
  | { kind: "found"; rect: SnapshotRect }
  | { kind: "missing" }
  | { kind: "ambiguous"; count: number }
  | { kind: "error"; detail: string };

type ScopeMatch = { kind: "scope"; scope: SnapshotScope } | { kind: "error"; detail: string };

type ScreenKindMatch = { kind: "kind"; screenKind: ScreenKind } | { kind: "error"; detail: string };

/**
 * 画面の種別を決める。Markdown があれば、渡された `screenKind` の有無によらず frontmatter の `kind` を確かめ、
 * `screenKind` も渡されていれば両者が一致するときだけ通す。Markdown が無ければ、渡された `screenKind` を使う。
 * 型を外れた JavaScript の呼び出しも止めるため、渡された値も `screen` か `dialog` かを確かめる。
 */
function resolveScreenKind(
  given: string | undefined,
  markdown: string | undefined,
): ScreenKindMatch {
  if (markdown === undefined) {
    if (given === undefined)
      return { kind: "error", detail: "markdownPath も screenKind も渡していない" };
    return validateScreenKind(given, "screenKind");
  }
  const fromMarkdown = readFrontmatterKind(markdown);
  if (fromMarkdown === undefined)
    return { kind: "error", detail: "frontmatter の kind を読めない" };
  const resolved = validateScreenKind(fromMarkdown, "kind");
  if (resolved.kind === "error" || given === undefined || given === resolved.screenKind)
    return resolved;
  return {
    kind: "error",
    detail: `screenKind「${given}」が frontmatter の kind「${resolved.screenKind}」と違う`,
  };
}

function validateScreenKind(value: string, label: "kind" | "screenKind"): ScreenKindMatch {
  if (value === "screen" || value === "dialog") return { kind: "kind", screenKind: value };
  return { kind: "error", detail: `${label} の値「${value}」は screen でも dialog でもない` };
}

/** 見えているダイアログが 1 つならその Locator を返す。0 件か 2 つ以上なら、ダイアログの中で探せないので誤りにする。 */
async function findDialogScope(page: SnapshotPage): Promise<ScopeMatch> {
  const dialogs = page.locator(DIALOG_SELECTOR);
  try {
    const visible: SnapshotLocator[] = [];
    const count = await dialogs.count();
    for (let index = 0; index < count; index += 1) {
      const item = dialogs.nth(index);
      if (await item.isVisible()) visible.push(item);
    }
    const [only] = visible;
    if (only === undefined) return { kind: "error", detail: "見えているダイアログが無い" };
    if (visible.length > 1)
      return { kind: "error", detail: `見えているダイアログが ${String(visible.length)} 件ある` };
    return { kind: "scope", scope: only };
  } catch (error) {
    return { kind: "error", detail: errorMessage(error) };
  }
}

async function resolveElementBounds(
  scope: SnapshotScope,
  element: ScreenElementSelectorSpec,
  inDialog: boolean,
  frame: SnapshotViewportOption,
): Promise<ElementMatch> {
  try {
    const hasTestId = element.testid !== undefined && element.testid.length > 0;
    const firstInDomOrder = element.testid !== undefined && isDynamicTestId(element.testid);
    const dataElement = scope.locator(toDataElementSelector(element.name));
    if (!hasTestId && (await dataElement.count()) > 0) {
      return matchRects(await visibleRects(dataElement, frame));
    }
    for (const locator of buildCandidateLocators(scope, element)) {
      const match = matchRects(await visibleRects(locator, frame), firstInDomOrder);
      if (match.kind !== "missing") return match;
    }
    // constraint: locator はダイアログの子孫だけを探すので、ダイアログの根に付いた要素 ID（例: ダイアログ本体）は、:scope で根の要素自身と照らす
    if (inDialog && element.testid !== undefined && hasTestId && !firstInDomOrder) {
      return matchRects(
        await visibleRects(scope.locator(`:scope${toTestIdSelector(element.testid)}`), frame),
      );
    }
    return { kind: "missing" };
  } catch (error) {
    return { kind: "error", detail: errorMessage(error) };
  }
}

function matchRects(rects: readonly SnapshotRect[], firstInDomOrder = false): ElementMatch {
  const [first] = rects;
  if (first === undefined) return { kind: "missing" };
  if (rects.length > 1 && !firstInDomOrder) return { kind: "ambiguous", count: rects.length };
  return { kind: "found", rect: first };
}

/** 要素と祖先の不透明度を掛け合わせた値。ブラウザーの中で実行するので、外の変数を使わない。 */
function effectiveOpacity(element: Element): number {
  let opacity = 1;
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    opacity *= Number(getComputedStyle(node).opacity);
  }
  return opacity;
}

/**
 * 見えている要素の矩形を、撮る画像の範囲に切り詰めて返す。
 * 画像の外にある要素、幅か高さが 1px 以下の要素（読み上げ専用の要素など）、祖先を含めた不透明度が 0 の要素は、見えていない要素として扱う。
 */
async function visibleRects(
  locator: SnapshotLocator,
  frame: SnapshotViewportOption,
): Promise<SnapshotRect[]> {
  const rects: SnapshotRect[] = [];
  const count = await locator.count();
  for (let index = 0; index < count; index += 1) {
    const item = locator.nth(index);
    if (!(await item.isVisible())) continue;
    if (item.evaluate !== undefined && (await item.evaluate(effectiveOpacity)) === 0) continue;
    const box = await item.boundingBox();
    if (box === null) continue;
    const x = Math.round(box.x);
    const y = Math.round(box.y);
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const width = Math.min(frame.width, x + Math.round(box.width)) - left;
    const height = Math.min(frame.height, y + Math.round(box.height)) - top;
    if (width <= 1 || height <= 1) continue;
    rects.push([left, top, width, height]);
  }
  return rects;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
