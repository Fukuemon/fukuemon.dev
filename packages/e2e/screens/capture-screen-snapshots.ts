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
 *      `kind` を決められないとき（`markdownPath` も `screenKind` も無い、`kind` が読めない、`screen`、`dialog`、`layout` 以外の値、渡した `screenKind` が `kind` と違う）も撮影を止める
 *   1. `## 構成要素` の表の要素 ID（data-testid）の列に値がある要素は、`[data-testid="<testid>"]` だけで探す。ロールと文言には落とさない
 *   2. 要素 ID の列が空の要素（実装の前の画面か、種別が表示の行）は、モックの `[data-element="<構成要素名>"]` を先に探す。
 *      `data-element` が DOM にあれば、見えていなくても、ロールと文言には落とさない。
 *      DOM に無ければ、要素の名前と種別から推したロールと文言で、名前を完全一致で探す。
 *      番号が `3-1` の形の子の要素は、ロールと文言を親の要素の中だけで探す。親が見つからない状態では、子も見つからない扱いにする
 *   3. 探し方ごとに、見えている一致を数える。1 件ならその座標を使い、0 件なら次の探し方へ進む。
 *      2 件以上なら次へ進まず、曖昧として撮影を止める。
 *      ただし、動的な部分（`{id}`）を持つ要素 ID は、表の 1 行が同じ種類の要素の並びを表すので、2 件以上なら DOM の順で先頭の要素を使う
 *   4. どの探し方でも見つからない要素は、`absent`（その状態で出ないはずの要素）にあれば `bounds` に入れず、戻り値の `missing` に名前を入れる。
 *      `absent` に無い要素が見つからないとき、`absent` の要素が出ているとき、`absent` に表に無い名前があるときは、撮影を止める
 *   5. 要素を探す途中で Playwright が例外を投げたら、状態と要素名を付けて撮影を止める
 *
 * 撮影を止めるときは、PNG、番号付きの PNG、`.bounds.json` を書かずに `ScreenSnapshotError` を投げる。
 * `marked` を渡さずに撮り直すときは、撮る状態と幅の番号付きの PNG が前の撮影で残っていれば消す。ほかの状態と幅の番号付きの PNG と、ほかのファイルは消さない。
 * 撮影や番号の印の処理が途中で失敗したときも、一時ディレクトリから出力先へ置き換えないため、新規撮影では出力先を書かず、前に撮った一式があれば残す。
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  DIALOG_SELECTOR,
  buildRoleLocators,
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
  /** 番号付きの PNG を撮るときだけ使う。番号の印を DOM に重ね、撮った後に外す */
  evaluate?(
    pageFunction: (markers: readonly SnapshotMarker[]) => void,
    markers: readonly SnapshotMarker[],
  ): Promise<unknown>;
} & SnapshotScope;

/** 番号付きの PNG に重ねる 1 つの印。`rect` は構成要素の座標、`number` は構成番号、`child` は親を持つ要素か。 */
export type SnapshotMarker = {
  number: string;
  rect: SnapshotRect;
  child: boolean;
};

/** 画面の種別。`dialog` のときだけ、表示されているダイアログの中で要素を探す。 */
export type ScreenKind = "screen" | "dialog" | "layout";

/**
 * `captureScreenSnapshot` に渡すもの。`elements` を省くと `markdownPath` の表から読む。
 * `screenKind` は画面の Markdown の frontmatter の `kind`。`markdownPath` を渡すときは省ける。`markdownPath` を渡すと、`screenKind` の有無によらず frontmatter から仕様の解析と同じ読み方で `kind` を読んで確かめる。
 * `markdownPath` を渡さずに `elements` だけを渡すときは、`screenKind` を必ず渡す。
 * `markdownPath` も `screenKind` も無いとき、`kind` が読めないとき、`screen`、`dialog`、`layout` 以外の値のとき、`markdownPath` と一緒に渡した `screenKind` が `kind` と違うときは、撮影を止める。
 * `absent` は、その状態で出ないはずの要素の名前。出ないはずの要素が無い状態でも、空の配列を渡す。
 * `marked` を true にすると、座標を測った後に構成番号の印を DOM に重ね、番号付きの PNG（`<stateId>.<viewport>.marked.png`）も撮る。Page に `evaluate` が要る。
 * true にしないときは、同じ状態と幅の番号付きの PNG が残っていれば、撮り直した一式に置き換えるのと一緒に消す。
 */
export type CaptureScreenSnapshotOptions = {
  screenId: string;
  stateId: string;
  viewport: SnapshotViewportOption;
  snapshotsDir: string;
  absent: readonly string[];
  marked?: boolean;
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
function createScreenSnapshotError(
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
  /** 番号付きの PNG のパス。`marked` を渡さなかったときは無い */
  markedPngPath?: string;
  boundsPath: string;
  viewport: SnapshotViewportOption;
  bounds: Record<string, SnapshotRect>;
  missing: string[];
};

const ELEMENT_TABLE_COLUMNS = 3;
const NUMBER_COLUMN_HEADER = "番号";
const NAME_COLUMN_HEADER = "構成要素";
const KIND_COLUMN_HEADER = "種別";
const TESTID_COLUMN_HEADER = "要素 ID（data-testid）";
/** 見出しの行が読めないときの、番号の列の無い前の形の表の列の並び */
const LEGACY_COLUMN_HEADERS = [NAME_COLUMN_HEADER, KIND_COLUMN_HEADER, TESTID_COLUMN_HEADER];
/** 構成要素の列から、種別の列と要素 ID の列までの列の数。見出しで列を引けない前の形の表で使う */
const KIND_COLUMN_OFFSET = 1;
const TESTID_COLUMN_OFFSET = 2;
const JSON_INDENT = 2;

/**
 * 画面仕様の Markdown から、`## 構成要素` の表（番号 | 構成要素 | 種別 | 要素 ID（data-testid））を読む。
 * 列は見出しの名前で引くので、種別の後にコンポーネントの列を足した 5 列の表も読む。
 * 番号の列の無い前の形の 3 列の表も読み、番号は行の順にする。
 *
 * @param markdown - 画面仕様の Markdown の全文
 * @returns 構成要素の探し方の配列。表が無ければ空の配列
 * @example
 * parseElementsFromScreenMarkdown("## 構成要素\n\n| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |\n| --- | --- | --- | --- |\n| 1 | 検索欄 | 入力 | `list-search` |\n");
 * // => [{ name: "検索欄", kind: "入力", testid: "list-search", number: "1" }]
 */
export function parseElementsFromScreenMarkdown(markdown: string): ScreenElementSelectorSpec[] {
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  let inElementsSection = false;
  let headerSeen = false;
  let separatorSeen = false;
  let headers: readonly string[] = LEGACY_COLUMN_HEADERS;
  const result: ScreenElementSelectorSpec[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const h2 = /^##\s+(.+?)\s*$/.exec(trimmed);
    if (h2 !== null) {
      inElementsSection = h2[1] === "構成要素";
      headerSeen = false;
      separatorSeen = false;
      headers = LEGACY_COLUMN_HEADERS;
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
      headers = cells.includes(NAME_COLUMN_HEADER) ? cells : LEGACY_COLUMN_HEADERS;
      continue;
    }
    if (!separatorSeen && cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      separatorSeen = true;
      continue;
    }

    const nameIndex = Math.max(headers.indexOf(NAME_COLUMN_HEADER), 0);
    const columnIndex = (header: string, offsetFromName: number): number => {
      const index = headers.indexOf(header);
      return index < 0 ? nameIndex + offsetFromName : index;
    };
    const cellOf = (header: string): string => {
      const index = headers.indexOf(header);
      return index < 0 ? "" : (cells[index] ?? "");
    };
    const name = cells[nameIndex] ?? "";
    const kind = cells[columnIndex(KIND_COLUMN_HEADER, KIND_COLUMN_OFFSET)] ?? "";
    // constraint: 要素 ID の列の見出しが `testid` の前の形の表も撮影に使われているので、見出しで引けない列は構成要素の列からの位置で読む
    const rawTestId = (cells[columnIndex(TESTID_COLUMN_HEADER, TESTID_COLUMN_OFFSET)] ?? "")
      .replace(/^`|`$/g, "")
      .trim();
    if (name.length === 0) continue;
    const number = headers.includes(NUMBER_COLUMN_HEADER)
      ? cellOf(NUMBER_COLUMN_HEADER)
      : String(result.length + 1);
    const separator = number.lastIndexOf("-");
    const parentNumber = separator > 0 ? number.slice(0, separator) : undefined;
    const parent =
      parentNumber === undefined
        ? undefined
        : result.find((el) => el.number === parentNumber)?.name;
    result.push({
      name,
      kind,
      ...(rawTestId.length > 0 ? { testid: rawTestId } : {}),
      number,
      ...(parent === undefined ? {} : { parent }),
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
 * @throws {Error} 出力先の置き換えに失敗したとき。元に戻せなかったときは、退避したファイルが出力先の `.snapshot-` で始まるディレクトリに残る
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
  const found = new Map<string, SnapshotLocator>();
  for (const element of scope.kind === "error" ? [] : elements) {
    const match = await resolveElementBounds(
      searchScope,
      element,
      found,
      screenKind === "dialog",
      viewport,
    );
    if (match.kind === "found") found.set(element.name, match.locator);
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
  const evaluate = page.evaluate?.bind(page);
  if (options.marked === true && evaluate === undefined) {
    problems.push({
      name: "番号の印",
      count: 0,
      reason: "error",
      detail: "番号付きの PNG を撮るには、Page に evaluate が要る",
    });
  }
  if (problems.length > 0) {
    throw createScreenSnapshotError(screenId, stateId, viewport.name, problems);
  }

  const outDir = join(snapshotsDir, screenId);
  const stem = `${stateId}.${viewport.name}`;
  const pngPath = join(outDir, `${stem}.png`);
  const boundsPath = join(outDir, `${stem}.bounds.json`);
  const markedPngPath =
    options.marked === true && evaluate !== undefined
      ? join(outDir, `${stem}${MARKED_PNG_SUFFIX}`)
      : undefined;
  const payload = {
    viewport: {
      name: viewport.name,
      width: viewport.width,
      height: viewport.height,
    },
    bounds,
  };
  const boundsJson = `${JSON.stringify(payload, null, JSON_INDENT)}\n`;

  const stageDir = mkdtempSync(join(tmpdir(), "screen-snapshot-"));
  try {
    const stagedPngPath = join(stageDir, `${stem}.png`);
    await page.screenshot({ path: stagedPngPath, fullPage: false });
    const stagedFiles: StagedSnapshotFile[] = [{ source: stagedPngPath, target: pngPath }];

    if (markedPngPath !== undefined && evaluate !== undefined) {
      const stagedMarkedPngPath = join(stageDir, `${stem}${MARKED_PNG_SUFFIX}`);
      const markers = buildSnapshotMarkers(elements, bounds);
      try {
        await evaluate(drawSnapshotMarkers, markers);
      } catch (error) {
        await evaluate(removeSnapshotMarkers, []).catch(() => undefined);
        throw error;
      }
      try {
        await page.screenshot({ path: stagedMarkedPngPath, fullPage: false });
      } finally {
        await evaluate(removeSnapshotMarkers, []);
      }
      stagedFiles.push({ source: stagedMarkedPngPath, target: markedPngPath });
    }

    const stagedBoundsPath = join(stageDir, `${stem}.bounds.json`);
    writeFileSync(stagedBoundsPath, boundsJson, "utf8");
    stagedFiles.push({ source: stagedBoundsPath, target: boundsPath });
    const staleFiles =
      markedPngPath === undefined ? [join(outDir, `${stem}${MARKED_PNG_SUFFIX}`)] : [];
    commitSnapshotFiles(outDir, stagedFiles, staleFiles);
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }

  return {
    pngPath,
    ...(markedPngPath === undefined ? {} : { markedPngPath }),
    boundsPath,
    viewport,
    bounds,
    missing,
  };
}

type StagedSnapshotFile = Readonly<{ source: string; target: string }>;
type PreparedSnapshotFile = Readonly<{ staged: string; target: string; backup: string }>;
type ReplacedSnapshotFile = Readonly<{ target: string; backup?: string }>;

// constraint: 出力先と同じディレクトリに一時ディレクトリを作り、同じファイルシステム上で rename して置き換える。途中で失敗したら退避した元のファイルを戻す
function commitSnapshotFiles(
  outDir: string,
  files: readonly StagedSnapshotFile[],
  staleFiles: readonly string[],
): void {
  const outDirExisted = existsSync(outDir);
  mkdirSync(outDir, { recursive: true });
  const commitDir = mkdtempSync(join(outDir, ".snapshot-"));
  const replaced: ReplacedSnapshotFile[] = [];
  let rollbackFailed = false;
  try {
    const prepared = files.map((file) => {
      const name = basename(file.target);
      const staged = join(commitDir, `next-${name}`);
      copyFileSync(file.source, staged);
      return { staged, target: file.target, backup: join(commitDir, `backup-${name}`) };
    });
    for (const target of staleFiles) {
      if (!existsSync(target) || statSync(target).isDirectory()) continue;
      const backup = join(commitDir, `backup-${basename(target)}`);
      renameSync(target, backup);
      replaced.push({ target, backup });
    }
    for (const entry of prepared) {
      replaced.push(
        replaceSingleSnapshotFile(entry, () => {
          rollbackFailed = true;
        }),
      );
    }
  } catch (error) {
    rollbackFailed = restoreReplacedFiles(replaced) || rollbackFailed;
    if (rollbackFailed) {
      throw new Error(
        `出力の置き換えに失敗し、元に戻せなかった。退避したファイルは ${commitDir} に残る: ${errorMessage(error)}`,
        { cause: error },
      );
    }
    rmSync(commitDir, { recursive: true, force: true });
    if (!outDirExisted) removeEmptyDirQuietly(outDir);
    throw error;
  }
  rmSync(commitDir, { recursive: true, force: true });
}

function replaceSingleSnapshotFile(
  entry: PreparedSnapshotFile,
  onRollbackError: () => void,
): ReplacedSnapshotFile {
  const backup =
    existsSync(entry.target) && !statSync(entry.target).isDirectory() ? entry.backup : undefined;
  if (backup !== undefined) renameSync(entry.target, backup);
  try {
    renameSync(entry.staged, entry.target);
  } catch (error) {
    if (backup !== undefined) {
      try {
        renameSync(backup, entry.target);
      } catch {
        onRollbackError();
      }
    }
    throw error;
  }
  return backup === undefined ? { target: entry.target } : { target: entry.target, backup };
}

function restoreReplacedFiles(replaced: readonly ReplacedSnapshotFile[]): boolean {
  let failed = false;
  for (const entry of [...replaced].reverse()) {
    try {
      rmSync(entry.target, { force: true });
      if (entry.backup !== undefined) renameSync(entry.backup, entry.target);
    } catch {
      failed = true;
    }
  }
  return failed;
}

function removeEmptyDirQuietly(dir: string): void {
  try {
    rmdirSync(dir);
  } catch {
    // constraint: 出力先に別のファイルがある等で空でないときはそのまま残し、元の失敗を伝える
  }
}

/** 番号付きの PNG の名前の末尾。`<stateId>.<viewport>.marked.png` にする */
const MARKED_PNG_SUFFIX = ".marked.png";

/**
 * 撮れた座標を持つ構成要素から、番号の印を表の順に作る。番号に `-` を含む要素を子とする。
 *
 * @param elements - 構成要素の探し方。`number` が無ければ表の順の番号にする
 * @param bounds - 撮れた座標
 * @returns 番号の印。座標の無い要素は入れない
 * @example
 * buildSnapshotMarkers([{ name: "カード", kind: "表示", number: "1" }], { カード: [0, 0, 10, 10] });
 * // => [{ number: "1", rect: [0, 0, 10, 10], child: false }]
 */
export function buildSnapshotMarkers(
  elements: readonly ScreenElementSelectorSpec[],
  bounds: Readonly<Record<string, SnapshotRect>>,
): SnapshotMarker[] {
  return elements.flatMap((element, index) => {
    const rect = bounds[element.name];
    if (rect === undefined) return [];
    const number = element.number ?? String(index + 1);
    return [{ number, rect, child: number.includes("-") }];
  });
}

/**
 * ブラウザの中で、構成要素の枠と番号の印を画面の上に重ねる。Page の evaluate に渡すので、外の変数を使わない。
 * 印は要素の左上の角に置き、先に置いた印と重なるときは右へずらす。親の枠は実線、子の枠は破線にする。
 * 印の層は manual の popover として後から開き、最上位レイヤーに出す。showModal で開いたダイアログは最上位レイヤーにあり、z-index では上に重ねられないためである。
 *
 * @param markers - 番号の印
 * @example
 * await page.evaluate(drawSnapshotMarkers, [{ number: "1", rect: [0, 0, 100, 40], child: false }]);
 */
function drawSnapshotMarkers(markers: readonly SnapshotMarker[]): void {
  const layerId = "screens-snapshot-markers";
  document.getElementById(layerId)?.remove();
  const layer = document.createElement("div");
  layer.id = layerId;
  layer.setAttribute("aria-hidden", "true");
  layer.popover = "manual";
  layer.style.cssText =
    "position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;";
  document.body.append(layer);
  layer.showPopover();
  const placed: DOMRect[] = [];
  const nudge = 2;
  for (const marker of markers) {
    const [x, y, width, height] = marker.rect;
    const frame = document.createElement("div");
    frame.style.cssText = `position:absolute;left:${String(x)}px;top:${String(y)}px;width:${String(width)}px;height:${String(height)}px;box-sizing:border-box;border:2px ${marker.child ? "dashed" : "solid"} rgba(220,38,38,0.85);border-radius:2px;`;
    layer.append(frame);
  }
  for (const marker of markers) {
    const [x, y] = marker.rect;
    const badge = document.createElement("div");
    badge.textContent = marker.number;
    badge.style.cssText = `position:absolute;left:0;top:0;padding:1px 5px;min-width:12px;text-align:center;border-radius:9px;font:700 11px/16px system-ui,sans-serif;color:#fff;background:${marker.child ? "#b91c1c" : "#7f1d1d"};box-shadow:0 0 0 1.5px #fff;white-space:nowrap;`;
    layer.append(badge);
    const size = badge.getBoundingClientRect();
    let left = Math.max(0, Math.min(x - nudge, window.innerWidth - size.width));
    const top = Math.max(0, Math.min(y - nudge, window.innerHeight - size.height));
    const overlaps = (l: number): boolean =>
      placed.some(
        (r) =>
          l < r.right && l + size.width > r.left && top < r.bottom && top + size.height > r.top,
      );
    while (overlaps(left) && left + size.width < window.innerWidth) left += nudge;
    badge.style.left = `${String(left)}px`;
    badge.style.top = `${String(top)}px`;
    placed.push(badge.getBoundingClientRect());
  }
}

/**
 * ブラウザの中で、drawSnapshotMarkers が重ねた印を外す。Page の evaluate に渡すので、外の変数を使わない。
 *
 * @example
 * await page.evaluate(removeSnapshotMarkers, []);
 */
function removeSnapshotMarkers(): void {
  document.getElementById("screens-snapshot-markers")?.remove();
}

/** `findAbsentElements` の動きを変える指定。 */
export type FindAbsentElementsOptions = {
  /**
   * 要素 ID も `data-element` も無い要素を、ロールと文言でも探すか。省くと true。
   * `data-element` の付け忘れを検出したい設計の Story の撮影では false を渡す。
   */
  matchByRole?: boolean;
};

/**
 * 今の表示に出ていない構成要素の名前を返す。`captureScreenSnapshot` の `absent` に渡す。
 * 座標を測るときと同じ範囲（`dialog` ならダイアログの中）、探し方（要素 ID、`data-element`、親の要素の中を含むロールと文言）、見え方の判定で数える。
 * ダイアログの根の要素に付いた要素 ID は出ているとし、撮る画像の外の要素と不透明度が 0 の要素は出ていないとする。
 * 複数見つかった要素と、探す途中で例外が出た要素は、出ていないとせず `captureScreenSnapshot` の誤りに任せる。
 * `options.matchByRole` に false を渡すと、要素 ID と `data-element` だけで探し、探す途中の例外はそのまま投げる。
 *
 * @param page - 表示の状態を整えた後の Page
 * @param elements - 構成要素の探し方
 * @param screenKind - 画面の Markdown の frontmatter の `kind`
 * @param frame - 撮る画像の寸法。`captureScreenSnapshot` に渡す `viewport` と同じ値を渡す
 * @param options - ロールと文言で探すかの指定
 * @returns 出ていない構成要素の名前。探す範囲のダイアログを決められないときは空にし、理由は `captureScreenSnapshot` の誤りに任せる
 * @example
 * await findAbsentElements(page, [{ name: "空の文", kind: "表示", testid: "empty" }], "screen", viewport); // => ["空の文"]
 */
export async function findAbsentElements(
  page: SnapshotPage,
  elements: readonly ScreenElementSelectorSpec[],
  screenKind: string | undefined,
  frame: SnapshotViewportOption,
  options?: FindAbsentElementsOptions,
): Promise<string[]> {
  const inDialog = screenKind === "dialog";
  const scope: ScopeMatch = inDialog ? await findDialogScope(page) : { kind: "scope", scope: page };
  if (scope.kind === "error") return [];
  const matchByRole = options?.matchByRole ?? true;
  const absent: string[] = [];
  const found = new Map<string, SnapshotLocator>();
  for (const element of elements) {
    if (!matchByRole) {
      const { name, testid = "" } = element;
      const hits =
        testid === ""
          ? await visibleRects(scope.scope.locator(toDataElementSelector(name)), frame)
          : await visibleTestIdHits(scope.scope, testid, inDialog, frame);
      if (hits.length === 0) absent.push(name);
      continue;
    }
    const match = await resolveElementBounds(scope.scope, element, found, inDialog, frame);
    if (match.kind === "found") found.set(element.name, match.locator);
    else if (match.kind === "missing") absent.push(element.name);
  }
  return absent;
}

type ElementMatch =
  | { kind: "found"; rect: SnapshotRect; locator: SnapshotLocator }
  | { kind: "missing" }
  | { kind: "ambiguous"; count: number }
  | { kind: "error"; detail: string };

/** 見えている 1 件の一致。子の要素を親の中で探すため、矩形と一緒に Locator を持つ。 */
type VisibleHit = { rect: SnapshotRect; locator: SnapshotLocator };

type ScopeMatch = { kind: "scope"; scope: SnapshotScope } | { kind: "error"; detail: string };

type ScreenKindMatch = { kind: "kind"; screenKind: ScreenKind } | { kind: "error"; detail: string };

/**
 * 画面の種別を決める。Markdown があれば、渡された `screenKind` の有無によらず frontmatter の `kind` を確かめ、
 * `screenKind` も渡されていれば両者が一致するときだけ通す。Markdown が無ければ、渡された `screenKind` を使う。
 * 型を外れた JavaScript の呼び出しも止めるため、渡された値も `screen`、`dialog`、`layout` のどれかを確かめる。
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
  if (value === "screen" || value === "dialog" || value === "layout")
    return { kind: "kind", screenKind: value };
  return {
    kind: "error",
    detail: `${label} の値「${value}」は screen、dialog、layout のどれでもない`,
  };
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

/**
 * 1 つの構成要素の矩形を探す。要素 ID と `data-element` は `scope` の全体で探す。
 * ロールと文言は、親を持つ要素なら親の要素の中だけで探し、親が見つかっていなければ探さずに見つからない扱いにする。
 * 名前の「」の中の文字が、別の親の中の同じ文字（ほかのカードの「確定する」など）に当たらないようにするためである。
 */
async function resolveElementBounds(
  scope: SnapshotScope,
  element: ScreenElementSelectorSpec,
  found: ReadonlyMap<string, SnapshotLocator>,
  inDialog: boolean,
  frame: SnapshotViewportOption,
): Promise<ElementMatch> {
  try {
    if (element.testid !== undefined && element.testid.length > 0) {
      return matchRects(
        await visibleTestIdHits(scope, element.testid, inDialog, frame),
        isDynamicTestId(element.testid),
      );
    }
    const dataElement = scope.locator(toDataElementSelector(element.name));
    if ((await dataElement.count()) > 0) {
      return matchRects(await visibleRects(dataElement, frame));
    }
    const parentLocator = element.parent === undefined ? undefined : found.get(element.parent);
    if (element.parent !== undefined && parentLocator === undefined) return { kind: "missing" };
    for (const locator of buildRoleLocators(parentLocator ?? scope, element)) {
      const match = matchRects(await visibleRects(locator, frame));
      if (match.kind !== "missing") return match;
    }
    return { kind: "missing" };
  } catch (error) {
    return { kind: "error", detail: errorMessage(error) };
  }
}

/** 要素 ID の見えている一致を返す。 */
async function visibleTestIdHits(
  scope: SnapshotScope,
  testid: string,
  inDialog: boolean,
  frame: SnapshotViewportOption,
): Promise<VisibleHit[]> {
  const selector = toTestIdSelector(testid);
  const hits = await visibleRects(scope.locator(selector), frame);
  if (hits.length > 0 || !inDialog || isDynamicTestId(testid)) return hits;
  // constraint: locator はダイアログの子孫だけを探すので、ダイアログの根に付いた要素 ID（例: ダイアログ本体）は、:scope で根の要素自身と照らす
  return visibleRects(scope.locator(`:scope${selector}`), frame);
}

function matchRects(hits: readonly VisibleHit[], firstInDomOrder = false): ElementMatch {
  const [first] = hits;
  if (first === undefined) return { kind: "missing" };
  if (hits.length > 1 && !firstInDomOrder) return { kind: "ambiguous", count: hits.length };
  return { kind: "found", rect: first.rect, locator: first.locator };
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
export async function visibleRects(
  locator: SnapshotLocator,
  frame: SnapshotViewportOption,
): Promise<VisibleHit[]> {
  const hits: VisibleHit[] = [];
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
    hits.push({ rect: [left, top, width, height], locator: item });
  }
  return hits;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
