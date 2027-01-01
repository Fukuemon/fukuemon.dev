import { z } from "zod";

import { embedIdSchema } from "./index";

/** 記事と枠のメッセージのバージョン。メッセージの形を互換なく変えるときに上げる */
export const MESSAGE_VERSION = 1;

/** 記事と枠が指すペインの ID */
export const paneIdSchema = z.enum(["editor", "preview", "log", "terminal", "sql"]);

const REQUEST_ID_MAX_LENGTH = 64;
const REASON_MAX_LENGTH = 200;

const version = z.literal(MESSAGE_VERSION);
const requestId = z.string().min(1).max(REQUEST_ID_MAX_LENGTH);
const reason = z.string().min(1).max(REASON_MAX_LENGTH);
/** 「保存」と「実行」の置き場の要求の番号。記事が増やし、枠は応答に同じ値を付ける */
const actionsRequest = z.number().int().nonnegative();

/** 記事のページが枠へ送るメッセージ。知らないキーを持つものは受け付けない */
export const articleMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("connect"),
    version,
    /** 記事のバーがペインを切り替えるか。false の枠は、自身のタブでペインを切り替える */
    controlsPanes: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("show-pane"),
    version,
    pane: paneIdSchema,
    focus: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("place-actions"),
    version,
    /** 「保存」と「実行」を枠の帯に出すか。false の枠は出さず、記事のバーが持つ */
    inFrame: z.boolean(),
    request: actionsRequest,
  }),
  z.strictObject({
    type: z.literal("place-close"),
    version,
    /** 面を閉じる「✕」を枠の帯に出すか。false の枠は出さない */
    inFrame: z.boolean(),
  }),
  // constraint: 前の版の枠はこの type を知らずに捨てる。記事は bottom-room-placed を受けるまで自分の余白を残す
  z.strictObject({
    type: z.literal("set-bottom-room"),
    version,
    /** 記事の下のバーが枠の下端を覆う高さ（px）。0 のときは覆わない。 */
    height: z.number().min(0),
  }),
  z.strictObject({
    type: z.literal("set-typing"),
    version,
    /** 画面のキーボードで文字を入力しているか。true の枠は、教材名の帯と状態の行を隠す。 */
    typing: z.boolean(),
    /** ファイルのタブも隠すか。枠は画面の高さを読めないので、記事が判定する。 */
    hideFileTabs: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("set-window-height"),
    version,
    /** 記事のウィンドウの高さが 500px 未満か。枠は自分の高さしか読めないので、記事が判定する。 */
    low: z.boolean(),
  }),
  z.strictObject({ type: z.literal("save"), version }),
  z.strictObject({ type: z.literal("run"), version }),
  z.strictObject({
    type: z.literal("set-theme"),
    version,
    // constraint: 値は @fukuemon/ui の ThemeChoice と同じにする。このパッケージの依存は zod だけなので、import しない
    theme: z.enum(["auto", "light", "dark"]),
  }),
  z.strictObject({ type: z.literal("prepare-switch"), version, requestId }),
]);

const paneSchema = z.discriminatedUnion("available", [
  z.strictObject({ id: paneIdSchema, available: z.literal(true) }),
  z.strictObject({
    id: paneIdSchema,
    available: z.literal(false),
    reason,
  }),
]);

const panesSchema = z
  .array(paneSchema)
  .min(1)
  .refine(
    (panes) => new Set(panes.map((pane) => pane.id)).size === panes.length,
    "panes の id は重ならないようにする",
  );

const switchResult = { type: z.literal("switch-result"), version, requestId };

/** 枠が記事のページへ送るメッセージ。知らないキーを持つものは受け付けない */
export const frameMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ready"), version, project: embedIdSchema, panes: panesSchema }),
  z.strictObject({
    type: z.literal("state"),
    version,
    project: embedIdSchema,
    pane: paneIdSchema,
    boot: z.enum(["idle", "booting", "ready", "failed"]),
    running: z.boolean(),
    canRun: z.boolean(),
    save: z.enum(["saved", "unsaved", "failed", "over-limit", "unavailable"]),
  }),
  // constraint: 前の版の記事はこの type を知らずに捨てる。state に項目を足すと、前の版の記事は state を丸ごと捨てる
  z.strictObject({
    type: z.literal("install-state"),
    version,
    project: embedIdSchema,
    /** `npm install` の途中なら true */
    installing: z.boolean(),
  }),
  // constraint: 記事はこれを受けるまでバーの「保存」と「実行」を残すので、place-actions を知らない枠でも操作できる
  z.strictObject({
    type: z.literal("actions-placed"),
    version,
    project: embedIdSchema,
    request: actionsRequest,
  }),
  // constraint: 記事はこれを受けるまで iframe を自分のバーの上で止めるので、set-bottom-room を知らない枠でも面が隠れない
  z.strictObject({
    type: z.literal("bottom-room-placed"),
    version,
    project: embedIdSchema,
  }),
  // constraint: 記事はこれを受けるまで自分の「✕」を残すので、place-close を知らない枠でも閉じられる
  z.strictObject({ type: z.literal("close-placed"), version, project: embedIdSchema }),
  z.strictObject({ type: z.literal("close-pane"), version, project: embedIdSchema }),
  z.strictObject({ type: z.literal("expand"), version }),
  z.discriminatedUnion("result", [
    z.strictObject({ ...switchResult, result: z.literal("ready") }),
    z.strictObject({ ...switchResult, result: z.literal("confirm"), reason }),
    z.strictObject({ ...switchResult, result: z.literal("blocked") }),
  ]),
]);

/** `paneIdSchema` が検証したペインの ID */
export type PaneId = z.infer<typeof paneIdSchema>;
/** `articleMessageSchema` が検証した、記事から枠へのメッセージ */
export type ArticleMessage = z.infer<typeof articleMessageSchema>;
/** `frameMessageSchema` が検証した、枠から記事へのメッセージ */
export type FrameMessage = z.infer<typeof frameMessageSchema>;

/**
 * 受け取った値を、記事から枠へのメッセージとして読む。送り元の origin と window は確かめないので、呼ぶ側が先に確かめる。
 *
 * @param data - `message` のイベントの `data`
 * @returns 形とバージョンが合えばメッセージ、合わなければ undefined。例外は投げない
 * @example
 * parseArticleMessage({ type: "run", version: 1 }); // => { type: "run", version: 1 }
 */
export const parseArticleMessage = (data: unknown): ArticleMessage | undefined =>
  articleMessageSchema.safeParse(data).data;

/**
 * 受け取った値を、枠から記事へのメッセージとして読む。送り元の origin と window は確かめないので、呼ぶ側が先に確かめる。
 *
 * @param data - `message` のイベントの `data`
 * @returns 形とバージョンが合えばメッセージ、合わなければ undefined。例外は投げない
 * @example
 * parseFrameMessage({ type: "expand", version: 1 }); // => { type: "expand", version: 1 }
 */
export const parseFrameMessage = (data: unknown): FrameMessage | undefined =>
  frameMessageSchema.safeParse(data).data;
