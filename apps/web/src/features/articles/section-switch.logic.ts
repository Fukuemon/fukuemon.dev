/**
 * 読んでいる節の判定と、教材を切り替えるかの計算（apps/web/adr/section-code-from-preceding-embed.md）。
 * DOM を読まず、値を受けて値を返す。
 */

/** 節の区切りの位置が、見えている本文の高さのこの割合より上にあれば、その節を読んでいるとする */
const SECTION_LINE = 0.45;

/** 実行環境の起動の段階。枠の `state` の `boot` と同じ値にする */
export type Boot = "idle" | "booting" | "ready" | "failed";

/**
 * 記事から見た枠の状態。
 * - `uncreated`: iframe を作っていない
 * - `unconnected`: iframe はあるが `ready` が届かないか、版が合わない
 * - `connected`: 枠と接続している。`boot` は `state` が届くまで undefined。`started` は一度でも起動を始めたか
 */
export type FrameState =
  | Readonly<{ kind: "uncreated" }>
  | Readonly<{ kind: "unconnected" }>
  | Readonly<{ kind: "connected"; boot: Boot | undefined; started: boolean }>;

/**
 * 読んでいる節の番号を返す。節は、上端が見えている本文の高さの 45% より上にある最後の区切りで決める。
 *
 * @param sectionTops - 節の区切り（埋め込みの要素）の上端。表示領域の上からの px を、文書の順に並べる
 * @param visibleHeight - 面に隠れていない本文の高さ
 * @returns 区切りの番号。どの区切りもまだ線より下なら 0
 * @example
 * readingSection([100, 900], 800); // => 0
 */
export function readingSection(sectionTops: readonly number[], visibleHeight: number): number {
  const line = visibleHeight * SECTION_LINE;
  return Math.max(
    0,
    sectionTops.findLastIndex((top) => top < line),
  );
}

/**
 * 起動を始めたかを、新しい `boot` の値で更新する。起動を始めた後は、枠が `idle` を返しても始めたままにする。
 *
 * @param started - それまでに起動を始めたか
 * @param boot - 届いた `boot`
 * @returns 起動を始めたか
 * @example
 * trackStarted(false, "booting"); // => true
 */
export const trackStarted = (started: boolean, boot: Boot): boolean => started || boot !== "idle";

/**
 * 読み進めて節が変わったときの動きを決める。
 * - `none`: 何もしない
 * - `select`: 開く教材の ID だけを替える
 * - `navigate`: 枠の URL を読んでいる節の教材に切り替える
 * - `offer`: 「「{名前}」のコードへ」のボタンを出す
 */
export type FollowAction = "none" | "select" | "navigate" | "offer";

/**
 * 読み進めによる自動の切り替えを決める。
 *
 * @param input - 枠の状態、枠に出している教材の ID、読んでいる節の教材の ID、訪問者が選んだ教材の切り替えを終えていないか
 * @returns 取る動き
 * @example
 * followSection({ frame: { kind: "uncreated" }, shownId: "a", readingId: "b", choosing: false }); // => "select"
 */
export function followSection(input: {
  frame: FrameState;
  shownId: string;
  readingId: string;
  choosing: boolean;
}): FollowAction {
  const { frame, shownId, readingId, choosing } = input;
  if (shownId === readingId) return "none";
  if (frame.kind === "uncreated") return "select";
  if (frame.kind === "unconnected") return "none";
  if (frame.started) return "offer";
  // constraint: 自動の prepare-switch は前の要求を置き換えるので、訪問者が選んだ切り替えの間は始めない
  return frame.boot === "idle" && !choosing ? "navigate" : "none";
}

/**
 * 訪問者が教材を選んで開くときの動き。
 * - `open`: 同じ教材なので、面を開くだけ
 * - `load`: iframe を作って読み込む
 * - `prepare`: 枠に `prepare-switch` を送り、保存を終えてから切り替える
 * - `confirm`: 保存を確かめられないので、書き換えを捨てて切り替えるかを確認する
 */
export type SwitchAction = "open" | "load" | "prepare" | "confirm";

/**
 * 本文のボタンか「「{名前}」のコードへ」で、教材を選んだときの動きを決める。
 *
 * @param input - 枠の状態、枠に出している教材の ID、選んだ教材の ID
 * @returns 取る動き
 * @example
 * requestSwitch({ frame: { kind: "unconnected" }, shownId: "a", targetId: "b" }); // => "confirm"
 */
export function requestSwitch(input: {
  frame: FrameState;
  shownId: string;
  targetId: string;
}): SwitchAction {
  const { frame, shownId, targetId } = input;
  if (frame.kind === "uncreated") return "load";
  if (shownId === targetId) return "open";
  return frame.kind === "connected" ? "prepare" : "confirm";
}

/** 枠の `switch-result` の `result` */
export type PrepareResult = "ready" | "confirm" | "blocked";

const AFTER_PREPARE = { ready: "navigate", confirm: "confirm", blocked: "stay" } as const;

/**
 * `prepare-switch` の応答の後の動きを決める。`blocked` は、枠が自分で確認を出しているので、切り替えない。
 *
 * @param result - `switch-result` の `result`
 * @returns `navigate`（切り替える）、`confirm`（破棄の確認を出す）、`stay`（切り替えない）
 * @example
 * afterPrepare("ready"); // => "navigate"
 */
export const afterPrepare = (result: PrepareResult): "navigate" | "confirm" | "stay" =>
  AFTER_PREPARE[result];
