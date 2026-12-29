#!/usr/bin/env node
/**
 * セマンティックトークンの組が、WCAG 2.2 のコントラスト比の基準に届くかを確認する。
 * コピーした後に、SOURCES、PREFIX、TEXT_PAIRS、NON_TEXT_PAIRS を、自分のトークンに合わせて書き換える。
 *
 * 使い方: node check-contrast.mts [--prefix <セマンティックトークンの接頭辞>] [--root <ブロック>]... [--resolve-from <ディレクトリ>] [CSS のファイルかパッケージのパス]...
 * - --root は、:root のほかに画面に効く値として読むブロックを、報告に出た形（`[data-theme=dark]`、`@media (prefers-color-scheme: dark) :root`）で渡す。
 *   ダークモードのように条件ごとの値があるときは、条件ごとに --root を替えて実行する。--root を渡すと、ほかの条件つきのブロックのセマンティックトークンの宣言は読み飛ばして数を出す
 * - 引数を省くと SOURCES を読む。リポジトリの中のファイルは ./ で始める。
 *   パッケージのパス（`@scope/name/dist/tokens.css` の形）は、カレントディレクトリの package.json から解決する
 * - --prefix は、PREFIX の代わりに読むセマンティックトークンの接頭辞。別の名前のトークンで同じ組を確かめるときに渡す
 * - --resolve-from は、パッケージのパスを解決する package.json のディレクトリ。モノレポで、パッケージが下の階層のワークスペース（`packages/ui` など）の依存にだけあるときに渡す
 *
 * 読む値: :root のブロック（`:root, :host` のようなセレクタの並びと、@layer の中を含む）の変数の宣言だけを、画面に効く値として読む。
 * - 値は、var() の参照（空白とフォールバックを含む）、#rgb、#rrggbb を受ける。同じ変数の値は、CSS のカスケードの順（!important、@layer の順、後の宣言）で決める。
 * - rgb()、hsl()、色の名前、calc() は色に解決できないと報告する。
 * - :root 以外のブロックと @media などの中の宣言は、PREFIX の変数なら確認できないと報告し、ほかの変数（プリミティブトークン）は読み飛ばして数を出す
 *
 * 終了コード: 0 は全部の組が基準に届いた、1 は届かない組か、色に解決できないトークンか、条件つきのブロックの中のセマンティックトークンの宣言か、CSS にない --root のブロックがある、2 は CSS が読めないか、--resolve-from の次にディレクトリがない
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";

const CATEGORICAL_COLOR_COUNT = 6;

/** プリミティブトークンの CSS を先に、セマンティックトークンの CSS を後に並べる。同じ名前は後の値が勝つ */
const SOURCES = ["./packages/ui/src/tokens/app.gen.css"];
/** セマンティックトークンの接頭辞。組の名前に付けて CSS の変数の名前にする */
let PREFIX = "--app-color-";

type Pair = readonly [foreground: string, background: string];

/** surface-ground、surface-pane、surface-pane-side、surface-pane-subtle は、コードを動かす画面だけの面（apps/playground/adr/flush-panes.md） */
const SURFACES = [
  "surface",
  "surface-subtle",
  "surface-raised",
  "surface-raised-subtle",
  "surface-ground",
  "surface-pane",
  "surface-pane-side",
  "surface-pane-subtle",
] as const;
const STATES = ["danger", "warning", "success", "info"] as const;
const DIFFS = ["add", "change", "remove"] as const;
const GLASS_SOLID = "surface-glass-solid";

/**
 * 文字と、その下の面の組。4.5:1 以上が要る。
 * - トップの庭の霞の上の字と、霞の上のボタンの字（今いる場所のボタンは地と字を反転する）
 * - 主の操作のボタンは、主の色の面に反転の文字を載せる
 * - 透過ガラスの面は、不透明フォールバック色（surface-glass-solid）の上で全ての操作文字と状態文字を確認する
 * - コンソールの warn と error の行は、時刻、出力元、Error のスタックの行を副の文字で載せる
 * - コードの字句と端末の色は、コードの面およびエディタ・パネル・ファイル一覧・端末の面の上で本文と同じ基準にする
 * - HTTP の流れの者の名前は、区別の色の文字で面に載る
 */
const TEXT_PAIRS: readonly Pair[] = [
  ...[...SURFACES, GLASS_SOLID, "primary-surface"].flatMap((bg): Pair[] => [
    ["text", bg],
    ["text-secondary", bg],
  ]),
  ...[...SURFACES, GLASS_SOLID].flatMap((bg): Pair[] => [
    ["primary", bg],
    ["primary-hover", bg],
    ["link", bg],
    ["link-visited", bg],
    ["link-external", bg],
    ["current-page", bg],
  ]),
  ["primary", "primary-surface"],
  ["text", "surface-card"],
  ["text-secondary", "surface-card"],
  ...["day", "night"].flatMap((t): Pair[] => [
    [`garden-ink-${t}`, `garden-mist-${t}`],
    [`garden-mist-${t}`, `garden-ink-${t}`],
  ]),
  ["text-inverse", "primary"],
  ["text-inverse", "primary-hover"],
  ["text-inverse", "danger"],
  ["text-inverse", "danger-hover"],
  ...STATES.flatMap((state): Pair[] => [
    ...[...SURFACES, GLASS_SOLID].map((bg): Pair => [state, bg]),
    [state, `${state}-surface`],
    ["text", `${state}-surface`],
  ]),
  ...DIFFS.flatMap((kind): Pair[] => [
    [`diff-${kind}`, "surface-pane"],
    [`diff-${kind}`, `diff-${kind}-surface`],
  ]),
  // constraint: ファイルの一覧の印は、一覧の面（PC は surface-pane-side、引き出しは surface）、開いた項目の面、選んだ項目の面に乗る
  ...(["add", "change"] as const).flatMap((kind): Pair[] =>
    ["surface", "surface-pane-side", "surface-ground", "primary-surface"].map(
      (bg): Pair => [`diff-${kind}`, bg],
    ),
  ),
  // constraint: 消えた行は diff-remove の字だけで塗るので、コードの色が乗るのは追加と変更の面だけである
  ...(["add", "change"] as const).flatMap((kind): Pair[] =>
    ["text", "comment", "keyword", "string", "number", "function", "type"].map(
      (t): Pair => [`code-${t}`, `diff-${kind}-surface`],
    ),
  ),
  // constraint: 追加と変更の面には、左端の印の「−」（diff-remove）と、行の中の特殊な字（danger）が乗る
  ...(["diff-remove", "danger"] as const).flatMap((fg): Pair[] => [
    [fg, "diff-add-surface"],
    [fg, "diff-change-surface"],
  ]),
  ["text-secondary", "warning-surface"],
  ["text-secondary", "danger-surface"],
  ...[
    "code-surface",
    "surface",
    "info-surface",
    "primary-surface",
    "surface-subtle",
    "surface-raised",
    "surface-ground",
    "surface-pane",
    "surface-pane-side",
    "surface-pane-subtle",
  ].flatMap((bg): Pair[] =>
    ["text", "comment", "keyword", "string", "number", "function", "type"].map(
      (t): Pair => [`code-${t}`, bg],
    ),
  ),
  ...["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"].flatMap(
    (colorName): Pair[] =>
      ["code-surface", "surface-pane", "surface-pane-side"].flatMap((bg): Pair[] => [
        [`code-ansi-${colorName}`, bg],
        [`code-ansi-bright-${colorName}`, bg],
      ]),
  ),
  ...Array.from({ length: CATEGORICAL_COLOR_COUNT }, (_, i) => i + 1).flatMap((n): Pair[] =>
    SURFACES.map((bg): Pair => [`categorical-${n}`, bg]),
  ),
  ["toast-text", "toast-surface"],
  ["toast-action", "toast-surface"],
];

/**
 * 文字でないもの（入力欄と押せるものの枠、フォーカスの表示）と、その下の面の組。3:1 以上が要る。
 * - トップの庭の霞の上のボタンの枠と、フォーカスの輪（輪は字の色で引く）
 * - フォーカスの表示は、墨の輪が、輪の乗る面（選んだ行、コードの面、コンソールの warn と error の行を含む）に対して 3:1 以上を保つ
 */
const NON_TEXT_PAIRS: readonly Pair[] = [
  ...["day", "night"].map((t): Pair => [`garden-edge-${t}`, `garden-mist-${t}`]),
  ["link", "surface-card"],
  ...[...SURFACES, GLASS_SOLID].flatMap((bg): Pair[] => [
    ["border-field", bg],
    ["primary", bg],
    ["danger", bg],
  ]),
  ...[
    ...SURFACES,
    GLASS_SOLID,
    "primary-surface",
    "code-surface",
    "warning-surface",
    "danger-surface",
  ].map((bg): Pair => ["focus", bg]),
  ["toast-danger", "toast-surface"],
  ["toast-warning", "toast-surface"],
  ["toast-success", "toast-surface"],
  ["toast-info", "toast-surface"],
  ["toast-action", "toast-surface"],
  // constraint: エディタの検索の一致の下線は、追加と変更の行の面の上にも引く
  ["info", "diff-add-surface"],
  ["info", "diff-change-surface"],
];

const TEXT_MINIMUM_RATIO = 4.5;
const NON_TEXT_MINIMUM_RATIO = 3;
const MAX_DEPTH = 10;
const ARGV_START = 2;
const EXIT_FAILED = 1;
const EXIT_ERROR = 2;
/** --root で渡したブロックの宣言を、同じカスケードの順の :root の宣言より 1 つ上に置くための倍率 */
const SELECTED_RANK_SCALE = 2;
const RATIO_DIGITS = 2;
/** !important の宣言を、通常の宣言の順（最大で layer の数 + 1）より上に置くための倍率 */
const IMPORTANT_RANK_SCALE = 2;
/** WCAG 2.2 の相対輝度の式の定数(出典: https://www.w3.org/TR/WCAG22/#dfn-relative-luminance) */
const SRGB = {
  channelMax: 255,
  linearThreshold: 0.04045,
  linearDivisor: 12.92,
  gammaOffset: 0.055,
  gammaDivisor: 1.055,
  gammaExponent: 2.4,
  redWeight: 0.2126,
  greenWeight: 0.7152,
  blueWeight: 0.0722,
  contrastOffset: 0.05,
} as const;
/** #rrggbb の赤、緑、青の 2 桁が始まる位置 */
const CHANNEL_OFFSETS = { red: 1, green: 3, blue: 5 } as const;
const CHANNEL_DIGITS = 2;
const HEX_RADIX = 16;

type Declaration = Readonly<{
  name: string;
  value: string;
  layer: string;
  important: boolean;
  selected: boolean;
}>;

const roots: string[] = [];
let resolveFrom = ".";
const properties = new Map<string, string>();
const conditional: string[] = [];
let skipped = 0;
let otherConditions = 0;
/** :root の宣言を、現れた順に並べる。全部を読んでから、カスケードの順で値を決める */
const declarations: Declaration[] = [];
/** 名前のある @layer を、最初に現れた順に並べる。後の layer ほど通常の宣言で勝つ */
const layers: string[] = [];
let anonymous = 0;
const matchedRoots = new Set<string>();

/**
 * CLI の起点。CSS を読んで画面に効く値を決め、全部の組のコントラスト比を確かめる。
 * 報告と失敗は標準エラーに出し、終了コードで終わる。
 */
function main(): void {
  const args: string[] = [];
  for (let i = ARGV_START; i < process.argv.length; i++) {
    const arg = process.argv[i] ?? "";
    if (arg === "--root") roots.push(process.argv[++i] ?? "");
    else if (arg === "--prefix") {
      PREFIX = process.argv[++i] ?? "";
      if (!/^--[a-z0-9-]+-$/.test(PREFIX)) {
        console.error(
          `--prefix の次にはセマンティックトークンの接頭辞（--app-color- の形）を書く: ${PREFIX}`,
        );
        process.exit(EXIT_ERROR);
      }
    } else if (arg === "--resolve-from") {
      resolveFrom = process.argv[++i] ?? "";
      if (!resolveFrom || resolveFrom.startsWith("--")) {
        console.error(
          `--resolve-from の次には package.json のあるディレクトリを書く: ${resolveFrom}`,
        );
        process.exit(EXIT_ERROR);
      }
    } else args.push(arg);
  }
  const sources = args.length ? args : SOURCES;
  for (const source of sources) {
    let css: string;
    try {
      css = readFileSync(locate(source), "utf8");
    } catch (error) {
      console.error(`読めない: ${source}\n${errorMessage(error)}`);
      return process.exit(EXIT_ERROR);
    }
    readDeclarations(withoutComments(css), source);
  }
  resolveCascade();
  const unmatched = roots.filter((r) => !matchedRoots.has(r));
  if (unmatched.length) {
    console.error(
      `--root のブロックが CSS にない: ${unmatched.map((r) => `"${r}"`).join("、")}。セレクタの名前を直す`,
    );
    process.exit(EXIT_FAILED);
  }
  if (skipped)
    console.error(
      `:root 以外のブロックか条件つきのブロックにあるプリミティブトークンの宣言を ${skipped} 個読み飛ばした`,
    );
  if (otherConditions)
    console.error(
      `--root の外の条件つきのブロックにあるセマンティックトークンの宣言を ${otherConditions} 個読み飛ばした`,
    );

  if (conditional.length) {
    console.error(
      `条件つきのブロック（@media、:root 以外のセレクタなど）の中のセマンティックトークンの宣言は確認できない。画面に効く値として読むなら、ブロックを --root で渡して実行する\n${conditional.join("\n")}`,
    );
    process.exit(EXIT_FAILED);
  }

  const failures = [
    ...pairFailures(TEXT_PAIRS, TEXT_MINIMUM_RATIO),
    ...pairFailures(NON_TEXT_PAIRS, NON_TEXT_MINIMUM_RATIO),
  ];
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(EXIT_FAILED);
  }
  console.log(`${TEXT_PAIRS.length + NON_TEXT_PAIRS.length} 組が基準に届いた`);
}

/**
 * コメントを外す。コメントに残した古い値や例の宣言を、今の値として読まないためである。
 *
 * @param css - CSS の中身
 * @returns コメントを外した CSS
 */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * :root の宣言から、変数ごとに画面に効く値を決めて properties に入れる。
 * 優先度が大きいほど勝ち、同じなら後の宣言が勝つ。--root で渡したブロックは、:root より詳細度が高いものとして扱う。セレクタの詳細度は計算しない。
 */
function resolveCascade(): void {
  const ranks = new Map<string, number>();
  for (const d of declarations) {
    const rank = cascadeRank(d.layer, d.important) * SELECTED_RANK_SCALE + (d.selected ? 1 : 0);
    if (rank >= (ranks.get(d.name) ?? -Infinity)) {
      properties.set(d.name, d.value);
      ranks.set(d.name, rank);
    }
  }
}

/**
 * 組ごとにコントラスト比を確かめる。
 *
 * @param pairs - 文字か文字でないものと、その下の面の組
 * @param minimum - 要るコントラスト比の下限
 * @returns 基準に届かない組と、色に解決できないトークンの報告の文
 */
function pairFailures(pairs: readonly Pair[], minimum: number): string[] {
  const failures: string[] = [];
  for (const [fg, bg] of pairs) {
    try {
      const ratio = contrast(color(fg), color(bg));
      if (ratio < minimum)
        failures.push(
          `${fg} は ${bg} の上で ${ratio.toFixed(RATIO_DIGITS)}:1。${minimum}:1 以上が要る`,
        );
    } catch (error) {
      failures.push(errorMessage(error));
    }
  }
  return failures;
}

/**
 * ブロックの入れ子をたどり、:root のブロックの宣言を declarations に、ほかのブロックのセマンティックトークンの宣言を conditional に入れる。
 * @layer は条件ではないので、ブロックの名前から外す。外側のブロックが @layer だけで、一番内側のセレクタの並びに :root があるときだけ、条件のない値とみなす。
 * 名前のない @layer は、それぞれ別の layer にする。
 *
 * @param css - コメントを外した CSS
 * @param source - 報告に出す CSS のパス
 */
function readDeclarations(css: string, source: string): void {
  const blocks: string[] = [];
  let text = "";
  const isLayer = (b: string): boolean => /^@layer\b/.test(b);
  const key = (): string => blocks.filter((b) => !isLayer(b)).join(" ");
  const isPlainRoot = (): boolean =>
    blocks.slice(0, -1).every(isLayer) &&
    (blocks.at(-1) ?? "").split(",").some((s) => s.trim() === ":root");
  const isRoot = (): boolean => {
    if (isPlainRoot()) return true;
    if (!roots.includes(key())) return false;
    matchedRoots.add(key());
    return true;
  };
  const layerName = (): string => blocks.filter(isLayer).map(nameOf).join(".");
  const flush = (): void => {
    const statement = /^@layer\s+([^{]+)$/.exec(text.trim());
    if (statement)
      for (const n of (statement[1] ?? "").split(","))
        order([layerName(), n.trim()].filter(Boolean).join("."));
    const m = /^(--[\w-]+)\s*:\s*([\s\S]+)$/.exec(text.trim());
    text = "";
    if (!m || !blocks.length) return;
    const name = m[1] ?? "";
    const raw = m[2] ?? "";
    const important = /!important\s*$/i.test(raw);
    const value = raw.replace(/\s*!important\s*$/i, "").trim();
    if (isRoot())
      declarations.push({ name, value, layer: layerName(), important, selected: !isPlainRoot() });
    else if (name.startsWith(PREFIX) && roots.length) otherConditions++;
    else if (name.startsWith(PREFIX)) conditional.push(`${source}: ${key()} の ${name}`);
    else skipped++;
  };
  for (const ch of css) {
    if (ch === "{") {
      const prelude = text.trim().replace(/\s+/g, " ");
      const block = prelude === "@layer" ? `@layer (anonymous ${anonymous++})` : prelude;
      blocks.push(block);
      if (isLayer(block)) order(layerName());
      text = "";
    } else if (ch === "}") {
      flush();
      blocks.pop();
    } else if (ch === ";") flush();
    else text += ch;
  }
}

function nameOf(block: string): string {
  return block.replace(/^@layer\s*/, "").trim();
}

function order(name: string): void {
  if (name && !layers.includes(name)) layers.push(name);
}

/**
 * CSS のカスケードの順を数にする。
 * 通常の宣言は、layer の中より layer の外が、前の layer より後の layer が勝つ。!important は全部の通常の宣言に勝ち、layer の順が逆になる。
 *
 * limit: 入れ子の layer は、名前を . でつないだ 1 つの layer として順に並べ、親と子の layer の順の細かい規則は扱わない。直す条件: 入れ子の layer で値が食い違う報告が出たとき
 *
 * @param layer - 宣言のある layer の名前。layer の外なら空
 * @param important - !important が付いているか
 * @returns 大きいほど勝つ順
 */
function cascadeRank(layer: string, important: boolean): number {
  const base = layers.length + 1;
  const position = layer ? layers.indexOf(layer) : base;
  return important ? IMPORTANT_RANK_SCALE * base + (layer ? base - position : 0) : position;
}

function locate(source: string): string {
  if (isAbsolute(source) || source.startsWith(".")) return resolve(source);
  return createRequire(join(resolve(resolveFrom), "package.json")).resolve(source);
}

/**
 * var() の参照をたどり、6 桁の 16 進の色にする。参照の先がなければフォールバックを使う。
 *
 * @param token - 接頭辞を除いたセマンティックトークンの名前
 * @returns #rrggbb の色
 * @throws 参照が循環するか MAX_DEPTH 段を超えるとき、参照の先もフォールバックもないとき、16 進の色にならないとき
 */
function color(token: string): string {
  let value = `var(${PREFIX}${token})`;
  const seen = new Set<string>();
  for (;;) {
    const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+?))?\s*\)$/.exec(value);
    if (!ref) break;
    const name = ref[1] ?? "";
    if (seen.has(name)) throw new Error(`${token} の参照が ${name} で循環する`);
    if (seen.size >= MAX_DEPTH) throw new Error(`${token} の参照が ${MAX_DEPTH} 段を超える`);
    seen.add(name);
    const defined = properties.get(name);
    if (defined !== undefined) value = defined;
    else if (ref[2] !== undefined) value = ref[2];
    else throw new Error(`${name} が定義されていない（${token}）`);
  }
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) {
    const [, r = "", g = "", b = ""] = short;
    value = `#${r}${r}${g}${g}${b}${b}`;
  }
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${token} の値 ${value} は 16 進の色でない`);
  return value;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [
    CHANNEL_OFFSETS.red,
    CHANNEL_OFFSETS.green,
    CHANNEL_OFFSETS.blue,
  ].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + CHANNEL_DIGITS), HEX_RADIX) / SRGB.channelMax;
    return c <= SRGB.linearThreshold
      ? c / SRGB.linearDivisor
      : ((c + SRGB.gammaOffset) / SRGB.gammaDivisor) ** SRGB.gammaExponent;
  });
  return SRGB.redWeight * r + SRGB.greenWeight * g + SRGB.blueWeight * b;
}

function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + SRGB.contrastOffset) / (lo + SRGB.contrastOffset);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

main();
