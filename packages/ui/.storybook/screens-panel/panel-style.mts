/**
 * 仕様パネルの色と CSS の雛形。色は CSS の変数にし、使う側が渡した色を、Storybook の theme から作る色に重ねる。
 *
 * 利用者のリポジトリへ manager.tsx と一緒に写す。パネルは Story の外側に描かれ、Story の CSS とトークンは届かない。
 */

/** パネルの色。値は CSS の色の文字列。 */
export type ScreensPanelColors = {
  /** 一覧と詳細の地。 */
  surface: string;
  /** 帯と、`code` の地。 */
  subtle: string;
  /** 画像の周りの地。 */
  ground: string;
  /** 本文の文字。 */
  text: string;
  /** 補足の文字。 */
  muted: string;
  /** 列と行の区切りの線。 */
  border: string;
  /** 入力の欄とボタンの枠。 */
  field: string;
  /** 押している切り替え、選んだ行の線、リンクの文字。 */
  primary: string;
  /** 選んだ行と、ボタンに重ねたときの地。 */
  primarySurface: string;
  /** `primary` の地の上の文字。 */
  onPrimary: string;
  /** キーボードのフォーカスの枠。 */
  focus: string;
  /** 注意と削除の文字と線。 */
  warn: string;
  /** 注意と削除の地。 */
  warnSurface: string;
  /** 画像の番号と枠。 */
  mark: string;
  /** `mark` の地の上の文字と、選んでいない番号の地。 */
  onMark: string;
};

/** `registerScreensPanel` の `colors`。Storybook の明暗に合わせて片方を使う。 */
export type ScreensPanelColorOverrides = {
  light?: Partial<ScreensPanelColors>;
  dark?: Partial<ScreensPanelColors>;
};

type Base = "light" | "dark";

/** theme から読めないときの色。 */
const FALLBACK: Record<Base, ScreensPanelColors> = {
  light: {
    surface: "#ffffff",
    subtle: "#f6f9fc",
    ground: "#eef1f5",
    text: "#2e3338",
    muted: "#5c6570",
    border: "#d9dee4",
    field: "#737b85",
    primary: "#005cbd",
    primarySurface: "#e3f0ff",
    onPrimary: "#ffffff",
    focus: "#1a1714",
    warn: "#a90000",
    warnSurface: "#fdeeee",
    mark: "#a81f3d",
    onMark: "#ffffff",
  },
  dark: {
    surface: "#222325",
    subtle: "#1b1c1d",
    ground: "#1b1c1d",
    text: "#c9cdcf",
    muted: "#a1a7ab",
    border: "#3d4043",
    field: "#81888d",
    primary: "#6cb0ff",
    primarySurface: "#1d3048",
    onPrimary: "#10151b",
    focus: "#f4f1ea",
    warn: "#ff9a8a",
    warnSurface: "#3a2220",
    mark: "#a81f3d",
    onMark: "#ffffff",
  },
};

/** 色ごとの、Storybook の theme の中の場所。無い色は FALLBACK を使う。 */
const THEME_PATHS: Partial<Record<keyof ScreensPanelColors, readonly string[]>> = {
  surface: ["background", "content"],
  subtle: ["background", "app"],
  ground: ["background", "app"],
  text: ["color", "defaultText"],
  muted: ["textMutedColor"],
  border: ["appBorderColor"],
  field: ["textMutedColor"],
  focus: ["color", "defaultText"],
};

/**
 * パネルで使う色を決める。地と文字は Storybook の theme から取り、強調と注意の色は読める組の既定値にする。
 * その上に、使う側が theme の明暗に合わせて渡した色を重ねる。
 *
 * @param theme - Storybook の manager の theme（`useTheme` の値）
 * @param overrides - 使う側が渡した色
 * @returns 全ての色
 * @example
 * resolveColors({ base: "dark" }, { dark: { primary: "#9ad3b6" } }).primary; // => "#9ad3b6"
 */
export function resolveColors(theme: unknown, overrides: ScreensPanelColorOverrides | undefined): ScreensPanelColors {
  const base: Base = read(theme, ["base"]) === "dark" ? "dark" : "light";
  const colors = { ...FALLBACK[base] };
  for (const key of colorKeys(colors)) {
    const path = THEME_PATHS[key];
    colors[key] = (path === undefined ? undefined : read(theme, path)) ?? colors[key];
    colors[key] = overrides?.[base]?.[key] ?? colors[key];
  }
  return colors;
}

function colorKeys(colors: ScreensPanelColors): (keyof ScreensPanelColors)[] {
  return Object.keys(colors).filter((key): key is keyof ScreensPanelColors => Object.hasOwn(colors, key));
}

function read(value: unknown, path: readonly string[]): string | undefined {
  let current = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = Reflect.get(current, key);
  }
  return typeof current === "string" && current !== "" ? current : undefined;
}

/**
 * パネルの `<style>` に入れる CSS を作る。クラスは `sp-` と `spe-` で始め、Storybook の manager のほかの要素に当てない。
 * 幅はパネルの大きさ（container query）で決めるので、下と右のどちらに置いても切り替わる。
 *
 * @param colors - `resolveColors` の結果
 * @returns CSS
 * @example
 * panelCss(resolveColors({ base: "light" }, undefined));
 */
export function panelCss(colors: ScreensPanelColors): string {
  const variables = colorKeys(colors)
    .map((key) => `--sp-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}: ${colors[key]};`)
    .join(" ");
  return `.sp { ${variables} }\n${PANEL_CSS}`;
}

const PANEL_CSS = `
.sp { container: screens-panel / size; height: 100%; min-height: 0; background: var(--sp-surface); color: var(--sp-text); font-size: 13px; line-height: 1.6; }
.sp *, .sp *::before, .sp *::after { box-sizing: border-box; }
/* 要素を選ぶセレクタの優先度を下げ、編集の欄（spe-）のボタンの色と字の指定を勝たせる */
:where(.sp) button, :where(.sp) select, :where(.sp) input, :where(.sp) textarea { font: inherit; color: inherit; }
:where(.sp) button { cursor: pointer; }
.sp fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.sp :focus-visible { outline: 2px solid var(--sp-focus); outline-offset: 2px; }
.sp-in { height: 100%; display: flex; flex-direction: column; min-height: 0; }
.sp-message { padding: 12px; margin: 0; }
.sp-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 12px; border-bottom: 1px solid var(--sp-border); background: var(--sp-subtle); }
.sp-title { font-weight: 700; overflow-wrap: anywhere; }
.sp-label { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--sp-muted); font-size: 12px; }
.sp-grow { flex: 1; }
.sp-select, .sp-search { min-height: 28px; min-width: 0; padding: 2px 8px; border: 1px solid var(--sp-field); border-radius: 4px; background: var(--sp-surface); }
.sp-select { max-width: 260px; }
.sp .sp-label select { color: var(--sp-text); }
.sp-btn { min-height: 28px; padding: 2px 10px; border: 1px solid var(--sp-field); border-radius: 4px; background: var(--sp-surface); white-space: nowrap; }
.sp-btn:hover { background: var(--sp-primary-surface); }
.sp .sp-btn[aria-pressed="true"] { background: var(--sp-primary); border-color: var(--sp-primary); color: var(--sp-on-primary); font-weight: 700; }
.sp .sp-btn:disabled { color: var(--sp-muted); border-style: dashed; background: transparent; cursor: not-allowed; }
.sp-seg { display: inline-flex; flex-wrap: wrap; }
.sp-seg .sp-btn { border-radius: 0; margin-left: -1px; }
.sp-seg .sp-btn:first-child { border-radius: 4px 0 0 4px; margin-left: 0; }
.sp-seg .sp-btn:last-child { border-radius: 0 4px 4px 0; }
.sp-seg .sp-btn:only-child { border-radius: 4px; }
.sp .sp-link { border: 0; background: none; padding: 2px 0; min-height: 24px; color: var(--sp-primary); text-decoration: underline; text-underline-offset: 3px; text-align: left; }
.sp-other { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 12px; border-bottom: 1px solid var(--sp-warn); border-left: 3px solid var(--sp-warn); background: var(--sp-warn-surface); }
.sp-cols { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(230px, 300px) minmax(0, 1fr) minmax(260px, 400px); grid-template-rows: minmax(0, 1fr); }
.sp-side { display: flex; flex-direction: column; min-height: 0; min-width: 0; border-right: 1px solid var(--sp-border); }
.sp-side > .sp-scroll { flex: 1; }
.sp-scroll { overflow: auto; min-height: 0; min-width: 0; }
.sp-filter { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid var(--sp-border); }
.sp-search { flex: 1 1 130px; }
/* 配布元と違う行。UA の既定の案内文の色は、地とのコントラスト比が 4.5 に届かない */
.sp-search::placeholder { color: var(--sp-muted); opacity: 1; }
.sp-check { display: inline-flex; align-items: center; gap: 6px; min-height: 24px; color: var(--sp-muted); font-size: 12px; }
.sp-check input { width: 16px; height: 16px; margin: 0; accent-color: var(--sp-primary); }
.sp-count { color: var(--sp-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.sp-rows { list-style: none; margin: 0; padding: 4px 0; }
.sp .sp-row { display: grid; grid-template-columns: 2.6em minmax(0, 1fr) auto; gap: 8px; align-items: baseline; width: 100%; min-height: 30px; padding: 4px 12px; border: 0; border-left: 3px solid transparent; background: none; text-align: left; }
.sp .sp-row:hover { background: var(--sp-subtle); }
.sp .sp-row[aria-current="true"] { background: var(--sp-primary-surface); border-left-color: var(--sp-primary); }
.sp .sp-row:focus-visible { outline-offset: -2px; }
.sp .sp-row[data-child] { padding-left: 28px; }
.sp-num { font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
.sp-name { overflow-wrap: anywhere; }
.sp-row[data-off] .sp-name, .sp-row[data-off] .sp-num { color: var(--sp-muted); font-weight: 400; }
.sp-tag { color: var(--sp-muted); font-size: 12px; white-space: nowrap; }
.sp-row[aria-current="true"] .sp-tag, .sp-row[aria-current="true"][data-off] .sp-name, .sp-row[aria-current="true"][data-off] .sp-num { color: var(--sp-text); }
.sp-note { margin: 0; padding: 8px 12px; color: var(--sp-muted); }
.sp-shot { position: relative; background: var(--sp-ground); }
.sp-canvas { position: relative; margin: 0 auto; }
.sp-canvas img { display: block; width: 100%; height: 100%; }
.sp-box { position: absolute; border: 2px solid var(--sp-mark); box-shadow: 0 0 0 1px var(--sp-on-mark), inset 0 0 0 1px var(--sp-on-mark); pointer-events: none; }
.sp-box[data-hover] { border-style: dashed; }
.sp .sp-mark { position: absolute; height: 24px; padding: 0; border: 2px solid var(--sp-mark); border-radius: 12px; background: var(--sp-on-mark); color: var(--sp-mark); font-size: 12px; font-weight: 700; line-height: 18px; text-align: center; font-variant-numeric: tabular-nums; }
/* 番号を出さない要素は、画像の文字を読めるように、中を塗らない薄い枠にする。押す操作は画像が受ける */
.sp .sp-mark[data-thin] { border: 1px solid color-mix(in srgb, var(--sp-mark) 25%, transparent); border-radius: 2px; background: transparent; }
/* 指すか選んだときだけ出す番号は、下の要素を指す操作と押す操作を遮らない */
.sp .sp-mark[data-through] { pointer-events: none; }
.sp .sp-mark[data-front] { z-index: 3; box-shadow: 0 0 0 2px var(--sp-on-mark); }
.sp .sp-mark[aria-pressed="true"] { z-index: 2; background: var(--sp-mark); color: var(--sp-on-mark); box-shadow: 0 0 0 2px var(--sp-on-mark); }
.sp .sp-mark:focus-visible { z-index: 3; box-shadow: 0 0 0 2px var(--sp-on-mark); }
.sp-detail-column { border-left: 1px solid var(--sp-border); }
.sp-step { position: sticky; top: 0; z-index: 4; display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-bottom: 1px solid var(--sp-border); background: var(--sp-surface); }
.sp .sp-back { display: none; }
.sp-detail { padding: 10px 14px 16px; }
.sp-detail h3 { margin: 0 0 4px; font-size: 15px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
.sp-detail h3 .sp-num { display: inline-block; margin-right: 4px; }
.sp-meta { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 0 0 10px; color: var(--sp-muted); font-size: 12px; }
.sp-detail h4 { margin: 12px 0 2px; font-size: 13px; font-weight: 700; }
.sp-detail p { margin: 0 0 4px; max-width: 46em; }
.sp-detail ul { margin: 0; padding-left: 1.3em; max-width: 46em; }
.sp-detail li { margin: 2px 0; overflow-wrap: anywhere; }
.sp-go { display: block; }
.sp code { padding: 0 4px; border: 1px solid var(--sp-border); border-radius: 4px; background: var(--sp-subtle); font-family: "Noto Sans Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; }
.sp-warning { margin: 0 0 10px; padding: 6px 10px; border-left: 3px solid var(--sp-warn); background: var(--sp-warn-surface); }
.sp-warning .sp-btn { margin: 4px 4px 0 0; }
.sp-result { padding: 8px 14px; border-bottom: 1px solid var(--sp-border); }
.sp-result p { margin: 0; }
.sp-result h3 { margin: 0 0 4px; font-size: 13px; font-weight: 700; }
.sp-result ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
@container screens-panel (max-width: 879px) {
  .sp-cols { grid-template-columns: minmax(210px, 2fr) 3fr; grid-template-rows: minmax(0, 45fr) minmax(0, 55fr); }
  .sp-side { grid-row: 1 / 3; }
  .sp-detail-column { border-left: 0; border-top: 1px solid var(--sp-border); }
}
@container screens-panel (max-width: 559px) {
  .sp-title { flex-basis: 100%; }
  .sp-bar .sp-grow, .sp-bar .sp-fit { display: none; }
  .sp-select { max-width: 170px; }
  .sp-cols { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 38fr) minmax(0, 62fr); }
  .sp-shot { grid-row: 1; border-bottom: 1px solid var(--sp-border); }
  .sp-side, .sp-detail-column { grid-row: 2; border: 0; }
  .sp-cols[data-view="detail"] .sp-side { display: none; }
  .sp-cols[data-view="list"] .sp-detail-column { display: none; }
  .sp .sp-back { display: inline-block; }
}
`;
