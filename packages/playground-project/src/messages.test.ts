import { describe, expect, it } from "vitest";

import {
  MESSAGE_VERSION,
  articleMessageSchema,
  frameMessageSchema,
  parseArticleMessage,
  parseFrameMessage,
} from "./messages";

const version = MESSAGE_VERSION;

const articleMessages = [
  { type: "connect", version, controlsPanes: true },
  { type: "connect", version, controlsPanes: false },
  { type: "show-pane", version, pane: "editor", focus: true },
  { type: "show-pane", version, pane: "preview", focus: false },
  { type: "place-actions", version, inFrame: true, request: 0 },
  { type: "place-actions", version, inFrame: false, request: 2 },
  { type: "place-close", version, inFrame: true },
  { type: "place-close", version, inFrame: false },
  { type: "save", version },
  { type: "run", version },
  { type: "set-theme", version, theme: "auto" },
  { type: "set-theme", version, theme: "light" },
  { type: "set-theme", version, theme: "dark" },
  { type: "prepare-switch", version, requestId: "a" },
] as const;

const project = "sql-intro/basic-select";

const ready = {
  type: "ready",
  version,
  project,
  panes: [
    { id: "editor", available: true },
    { id: "terminal", available: false, reason: "このプロジェクトでは使えない" },
  ],
} as const;

const state = {
  type: "state",
  version,
  project,
  pane: "sql",
  boot: "idle",
  running: false,
  canRun: true,
  save: "saved",
} as const;

const frameMessages = [
  ready,
  state,
  ...(["booting", "ready", "failed"] as const).map((boot) => ({ ...state, boot })),
  ...(["unsaved", "failed", "over-limit", "unavailable"] as const).map((save) => ({
    ...state,
    save,
  })),
  { type: "actions-placed", version, project, request: 2 },
  { type: "install-state", version, project, installing: true },
  { type: "install-state", version, project, installing: false },
  { type: "close-placed", version, project },
  { type: "close-pane", version, project },
  { type: "expand", version },
  { type: "switch-result", version, requestId: "a", result: "ready" },
  { type: "switch-result", version, requestId: "a", result: "confirm", reason: "消える" },
  { type: "switch-result", version, requestId: "a", result: "blocked" },
] as const;

const sides = [
  ["記事から枠", parseArticleMessage, articleMessages, frameMessages],
  ["枠から記事", parseFrameMessage, frameMessages, articleMessages],
] as const;

describe.each(sides)("%sへのメッセージ", (_, parse, own, others) => {
  it.each(own.map((message) => [JSON.stringify(message), message]))(
    "%s を受け付ける",
    (_label, message) => {
      expect(parse(message)).toStrictEqual(message);
    },
  );

  it.each(own.map((message) => [message.type, message]))(
    "%s の欠けたキー、知らないキー、違うバージョンを捨てる",
    (_type, message) => {
      for (const key of Object.keys(message)) {
        expect(parse(Object.fromEntries(Object.entries(message).filter(([k]) => k !== key)))).toBe(
          undefined,
        );
      }
      expect(parse({ ...message, extra: 1 })).toBe(undefined);
      expect(parse({ ...message, version: 2 })).toBe(undefined);
      expect(parse({ ...message, version: "1" })).toBe(undefined);
    },
  );

  it.each(others.map((message) => [message.type, message]))(
    "逆の向きの %s を捨てる",
    (_type, message) => {
      expect(parse(message)).toBe(undefined);
    },
  );

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["文字", "connect"],
    ["数値", 1],
    ["配列", [{ type: "connect", version }]],
    ["知らない type", { type: "reload", version }],
    ["別の用途のメッセージ", { type: "preview:open", url: "https://example.com/" }],
  ])("%s を、投げずに捨てる", (_label, data) => {
    expect(parse(data)).toBe(undefined);
  });
});

const accepts = (data: unknown) =>
  articleMessageSchema.safeParse(data).success || frameMessageSchema.safeParse(data).success;

const prepare = (requestId: unknown) => ({ type: "prepare-switch", version, requestId });
const confirm = { type: "switch-result", version, requestId: "a", result: "confirm" };
const unavailable = (reason: string) => ({
  ...ready,
  panes: [{ id: "log", available: false, reason }],
});

describe("値の境界", () => {
  it.each([
    ["64 文字の requestId", prepare("a".repeat(64))],
    ["200 文字の切り替えの理由", { ...confirm, reason: "a".repeat(200) }],
    ["200 文字の使えない理由", unavailable("a".repeat(200))],
  ])("%s を受け付ける", (_, data) => {
    expect(accepts(data)).toBe(true);
  });

  it.each([
    ["型の違う controlsPanes", { type: "connect", version, controlsPanes: "true" }],
    ["型の違う inFrame", { type: "place-close", version, inFrame: "true" }],
    [".. を含む close-pane の project", { type: "close-pane", version, project: "a/.." }],
    ["型の違う focus", { type: "show-pane", version, pane: "editor", focus: "true" }],
    ["知らないペイン", { type: "show-pane", version, pane: "files", focus: true }],
    ["知らない theme", { type: "set-theme", version, theme: "sepia" }],
    ["型の違う running", { ...state, running: 0 }],
    ["知らない boot", { ...state, boot: "stopped" }],
    ["知らない save", { ...state, save: "dirty" }],
    ["知らない result", { ...confirm, result: "later", reason: "消える" }],
    ["空の requestId", prepare("")],
    ["65 文字の requestId", prepare("a".repeat(65))],
    ["理由の無い confirm", confirm],
    ["空の切り替えの理由", { ...confirm, reason: "" }],
    ["201 文字の切り替えの理由", { ...confirm, reason: "a".repeat(201) }],
    ["理由を持つ切り替えの ready", { ...confirm, result: "ready", reason: "消える" }],
    ["理由を持つ blocked", { ...confirm, result: "blocked", reason: "消える" }],
    ["空の panes", { ...ready, panes: [] }],
    [
      "id の重なる panes",
      {
        ...ready,
        panes: [
          { id: "editor", available: true },
          { id: "editor", available: false, reason: "重なり" },
        ],
      },
    ],
    ["理由の無い使えないペイン", { ...ready, panes: [{ id: "log", available: false }] }],
    ["理由を持つ使えるペイン", { ...ready, panes: [{ id: "log", available: true, reason: "a" }] }],
    ["空の使えない理由", unavailable("")],
    ["201 文字の使えない理由", unavailable("a".repeat(201))],
    [".. を含む project", { ...state, project: "../secret" }],
    [".. を含む ready の project", { ...ready, project: "a/.." }],
  ])("%s を捨てる", (_, data) => {
    expect(accepts(data)).toBe(false);
  });
});

describe("set-window-height", () => {
  it.each([
    ["low を持つ", { type: "set-window-height", version: 1, low: true }, true],
    ["low が無い", { type: "set-window-height", version: 1 }, false],
    ["知らないキーを持つ", { type: "set-window-height", version: 1, low: true, height: 1 }, false],
  ])("%s", (_, data, accepted) => {
    expect(parseArticleMessage(data) !== undefined).toBe(accepted);
  });
});
