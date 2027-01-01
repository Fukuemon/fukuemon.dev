/**
 * 記事に 1 つの実行環境の枠と、その接続の操作。
 * iframe の読み込み、枠とのメッセージ、教材の切り替え、接続に応じたバーの表示を持つ。面の開閉と大きさは持たない。
 */
import type { ArticleMessage, FrameMessage, PaneId } from "@fukuemon/playground-project/messages";
import { readThemeChoice, THEME_CHANGE, withThemeParam } from "@fukuemon/ui/color-theme";
import { PLAYGROUND_ORIGIN } from "../../shared/playground-origin";
import { releasesRoom, roomToSend } from "./bottom-room.logic";
import { createSwitchRequests, listenToFrame, type SwitchRequests } from "./frame-link.adapter";
import {
  followSection,
  requestSwitch,
  trackStarted,
  type FrameState,
} from "./section-switch.logic";
import { LOW_NARROW } from "./sheet-gesture.logic";

/** 本文の埋め込み 1 つの教材 */
export type Code = {
  id: string;
  name: string;
  src: string;
  title: string;
  /** 枠の上端にタブが並ぶ、SQL だけの教材か */
  sql: boolean;
  element: HTMLElement;
};

const PANE_IDS = [
  "editor",
  "preview",
  "log",
  "terminal",
  "sql",
] as const satisfies readonly PaneId[];

const paneIdOf = (button: HTMLElement): PaneId =>
  PANE_IDS.find((id) => id === button.dataset["barPane"]) ?? "editor";

type Ready = Extract<FrameMessage, { type: "ready" }>;
type FrameReport = Extract<FrameMessage, { type: "state" }>;

/** 枠に知らせる、入力中かどうかと、ファイルのタブを隠すかどうか */
type Typing = { typing: boolean; hideFileTabs: boolean };

/** 面の側が受け持つ操作 */
export type PaneHost = {
  isOpen: () => boolean;
  isWide: () => boolean;
  show: (opener: HTMLElement) => void;
  expand: () => void;
  close: () => void;
  rerender: () => void;
  refitKeyboard: () => void;
};

/** 「保存」の読み上げの説明。枠の状態の行の文に合わせる */
const SAVE_LABELS: Record<FrameReport["save"], string> = {
  saved: "保存済み",
  unsaved: "未保存",
  failed: "保存できませんでした",
  "over-limit": "保存していません",
  unavailable: "保存できません",
};

/** 面を閉じたままでは見えないので、知らせる保存の状態と文 */
const SAVE_FAILURES: Partial<Record<FrameReport["save"], string>> = {
  failed: "保存できませんでした。「コード」を押して確認してください。",
  "over-limit": "保存していません。「コード」を押して確認してください。",
};

type Elements = {
  root: HTMLElement;
  dock: HTMLElement;
  bar: HTMLElement;
  slot: HTMLElement;
  openCode: HTMLButtonElement;
  paneButtons: HTMLButtonElement[];
  actions: HTMLElement;
  dismiss: HTMLButtonElement;
  save: HTMLButtonElement;
  saveStatus: HTMLElement;
  run: HTMLButtonElement;
  offer: HTMLButtonElement;
  why: HTMLElement;
  saveFailure: HTMLElement;
  saveAlert: HTMLElement;
  dialog: HTMLDialogElement;
  discardReason: HTMLElement;
  grab: HTMLButtonElement;
};

type Link = {
  frame: HTMLIFrameElement | undefined;
  shown: Code;
  reading: Code;
  ready: Ready | undefined;
  report: FrameReport | undefined;
  /** 枠が `npm install` の途中だと知らせたか */
  installing: boolean;
  /** 起動を一度でも始めたか */
  started: boolean;
  /** 保存を確かめられなかったので、読み進めによる切り替えを止めたか */
  held: boolean;
  pane: PaneId | undefined;
  /** 次の `ready` の後に出すペイン。`pane` は枠の `state` が上書きするので、別に持つ */
  wanted: PaneId | undefined;
  focusOnReady: boolean;
  paneSent: boolean;
  /** 最後に送った置き場の要求の番号。接続し直しても戻さない */
  actionsRequest: number;
  /** 枠が「保存」と「実行」を、最後に送った要求のとおりに自分の帯に出したと知らせたか */
  framePlaced: boolean;
  /** 枠が「✕」を自分の帯に出したと知らせたか */
  closePlaced: boolean;
  /** 下のバーが覆う高さを受け取ったと知らせた枠の、教材の ID */
  roomPlacedBy: string | undefined;
  /** 接続の後に最後に送った、下のバーが覆う高さ */
  sentRoom: number | undefined;
  /** 読み進めによる切り替えの、応答を待っている教材の ID */
  following: string | undefined;
  /** 面の側が判定した、入力中かどうかとファイルのタブを隠すかどうか */
  typing: Typing;
  /** 訪問者が選んだ切り替えのうち、応答か破棄の確認を待っている数。後から選んだ方が前の要求を置き換えても、両方を数える */
  choosing: number;
};

type Context = {
  elements: Elements;
  host: PaneHost;
  codes: Code[];
  link: Link;
  switches: SwitchRequests;
  listening: Promise<void> | undefined;
  /** 枠の知らせの受け口を登録できたか */
  listened: boolean;
};

const UNCONFIRMED = "保存されたか確認できないため、変更した内容が失われることがあります。";

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`記事の面の要素が無い: ${selector}`);
  return element;
}

const readElements = (root: HTMLElement): Elements => ({
  root,
  dock: find(root, "[data-dock]"),
  bar: find(root, "[data-pane-bar]"),
  slot: find(root, "[data-frame-slot]"),
  openCode: find(root, "[data-open-code]"),
  paneButtons: [...root.querySelectorAll<HTMLButtonElement>("[data-bar-pane]")],
  actions: find(root, "[data-actions-bar]"),
  dismiss: find(root, "[data-dismiss]"),
  save: find(root, "[data-save]"),
  saveStatus: find(root, "[data-save-status]"),
  run: find(root, "[data-run]"),
  offer: find(root, "[data-offer]"),
  why: find(root, "[data-why]"),
  saveFailure: find(root, "[data-save-failure]"),
  saveAlert: find(root, "[data-save-alert]"),
  dialog: find(root, "[data-discard]"),
  discardReason: find(root, "[data-discard-reason]"),
  grab: find(root, "[data-grab]"),
});

/** 本文の埋め込みの「エディタで開く」 */
const bodyButton = (code: Code) =>
  code.element.querySelector<HTMLElement>(".playground-embed-open");

const themedSrc = (code: Code) =>
  withThemeParam(code.src, readThemeChoice(document.documentElement));

function send({ link }: Context, message: ArticleMessage): void {
  link.frame?.contentWindow?.postMessage(message, PLAYGROUND_ORIGIN);
}

// constraint: 枠は別の origin で保存した値を読めないので、開いた後に選び直した値はメッセージで渡す
function sendTheme(context: Context): void {
  const theme = readThemeChoice(document.documentElement);
  if (theme !== undefined) send(context, { type: "set-theme", version: 1, theme });
}

/** これより前の要求への応答を無効にする */
function invalidatePlacement({ link }: Context): void {
  link.actionsRequest += 1;
  link.framePlaced = false;
}

// constraint: 枠の 500px 未満の配置の境にそろえる（apps/playground の useLayoutMode）
const LOW_WINDOW = "(max-height: 499.98px)";

function sendWindowHeight(context: Context): void {
  const low = matchMedia(LOW_WINDOW).matches;
  send(context, { type: "set-window-height", version: 1, low });
}

function sendPlaceActions(context: Context): void {
  if (context.host.isWide()) return;
  invalidatePlacement(context);
  // constraint: 低い横向きは帯が低いので、「保存」と「実行」を記事のバーに出す。枠は高さを読めないので、記事が知らせる
  const inFrame = !matchMedia(LOW_NARROW).matches;
  const request = context.link.actionsRequest;
  send(context, { type: "place-actions", version: 1, inFrame, request });
  context.host.rerender();
}

/** 枠の応答と送った高さを捨てる。応答が届くまで、記事は自分の余白を残す */
function forgetRoom({ link }: Context): void {
  link.roomPlacedBy = undefined;
  link.sentRoom = undefined;
}

/** 下のバーが枠の下端を覆う高さを、変わったときだけ知らせる。面を閉じている間はバーを隠すので送らない */
function sendBottomRoom(context: Context): void {
  const { link, host, elements } = context;
  if (!link.ready || !host.isOpen() || host.isWide()) return;
  const { dock, bar, actions } = elements;
  const tops = [bar, actions]
    .filter((row) => row.getClientRects().length > 0)
    .map((row) => row.getBoundingClientRect().top);
  const measure = {
    offset: Number.parseFloat(getComputedStyle(dock).bottom) || 0,
    bottom: dock.getBoundingClientRect().bottom,
    tops,
  };
  const height = roomToSend(measure, matchMedia(LOW_NARROW).matches);
  if (height === link.sentRoom) return;
  link.sentRoom = height;
  send(context, { type: "set-bottom-room", version: 1, height });
}

function sendTyping(context: Context): void {
  send(context, { type: "set-typing", version: 1, ...context.link.typing });
}

/** 変わったときだけ知らせる。接続していない枠には送らず、`ready` の後に送る */
function setTyping(context: Context, next: Typing): void {
  const { link } = context;
  if (link.typing.typing === next.typing && link.typing.hideFileTabs === next.hideFileTabs) return;
  link.typing = next;
  if (link.ready) sendTyping(context);
}

function sendConnect(context: Context): void {
  // constraint: 受け口が無いまま接続すると、枠はタブを隠すのに、記事は `ready` を受けられずペインのボタンを出せない
  if (!context.listened) return;
  invalidatePlacement(context);
  send(context, { type: "connect", version: 1, controlsPanes: !context.host.isWide() });
  context.link.closePlaced = false;
  forgetRoom(context);
  context.host.rerender();
  sendPlaceActions(context);
  sendWindowHeight(context);
}

function frameState({ link }: Context): FrameState {
  if (!link.frame) return { kind: "uncreated" };
  if (!link.ready) return { kind: "unconnected" };
  return { kind: "connected", boot: link.report?.boot, started: link.started };
}

function renderOffer({ link, elements }: Context): void {
  const stopped = link.started || link.held;
  const hidden = !link.frame || !stopped || link.reading.id === link.shown.id;
  elements.offer.hidden = hidden;
  if (!hidden) elements.offer.textContent = `「${link.reading.name}」のコードへ`;
}

function hideWhy({ elements }: Context): void {
  elements.why.hidden = true;
}

function renderPaneButton(context: Context, button: HTMLButtonElement, open: boolean): void {
  const { link } = context;
  const id = paneIdOf(button);
  const info = link.ready?.panes.find((pane) => pane.id === id);
  const editor = id === "editor";
  button.hidden = !editor && !info;
  const reason = info && !info.available ? info.reason : undefined;
  if (reason === undefined) button.removeAttribute("aria-disabled");
  else button.setAttribute("aria-disabled", "true");
  find(context.elements.root, `#article-why-${id}`).textContent = reason ?? "";
  const selected = link.ready ? link.pane === id : editor;
  button.setAttribute("aria-pressed", String(open && selected));
  if (editor) find(button, "[data-full-label]").textContent = link.ready ? "エディタ" : "コード";
}

/**
 * 接続の状態に合わせて、バーのペインのボタン、「保存」と「実行」、節のコードへのボタンを描く。
 */
function renderConnection(context: Context): void {
  const { elements, host, link } = context;
  const open = host.isOpen();
  for (const button of elements.paneButtons) renderPaneButton(context, button, open);
  const low = matchMedia(LOW_NARROW).matches;
  const inFrame = link.framePlaced && !low;
  const actions = !!link.ready && open && !host.isWide() && !inFrame;
  const selected = link.pane ?? "editor";
  // constraint: 横向きの 1 列の「保存」は、エディタを見ているときだけ出す
  const save = !low || selected === "editor";
  const leaving = actions && save ? undefined : actions ? elements.save : elements.actions;
  // constraint: 隠すと中のフォーカスは body に移り、保存のキーが枠に届かなくなるので、先にバーへ移す
  if (leaving?.contains(document.activeElement)) {
    elements.paneButtons.find((button) => paneIdOf(button) === selected)?.focus();
  }
  elements.actions.hidden = !actions;
  elements.save.hidden = !save;
  renderSaveState(context);
  renderSaveFailure(context);
  renderDismiss(context);
  elements.root.toggleAttribute("data-grab-row", !link.ready && link.shown.sql);
  elements.root.toggleAttribute("data-actions", actions);
  const canRun = !!link.report?.canRun && !link.report.running;
  if (canRun) elements.run.removeAttribute("aria-disabled");
  else elements.run.setAttribute("aria-disabled", "true");
  const opens = link.frame ? link.shown : link.reading;
  elements.openCode.setAttribute("aria-label", `コード ${opens.name}`);
  elements.root.toggleAttribute(
    "data-room-in-frame",
    releasesRoom(link.roomPlacedBy, link.shown.id),
  );
  sendBottomRoom(context);
  if (!link.ready) hideWhy(context);
  renderOffer(context);
}

/** 枠が「✕」を出している間は、記事の「✕」を消す */
function renderDismiss({ elements, host, link }: Context): void {
  const inFrame = !!link.ready && host.isWide() && link.closePlaced;
  // constraint: 隠すとブラウザがフォーカスを外すことがあるので、隠す前に枠へ移す
  if (inFrame && document.activeElement === elements.dismiss) link.frame?.focus();
  elements.root.toggleAttribute("data-close-in-frame", inFrame);
}

/** 「保存」の印と読み上げの説明を、枠が知らせた保存の状態にする */
function renderSaveState({ link, elements }: Context): void {
  const state = link.report?.save;
  if (state) elements.save.dataset["state"] = state;
  else delete elements.save.dataset["state"];
  // constraint: 文を選ぶ順は枠の状態の行に合わせ、保存できないことを npm install の途中より先に出す
  const loading = link.installing && state !== "unavailable";
  elements.saveStatus.textContent = state ? (loading ? "読み込み中" : SAVE_LABELS[state]) : "";
}

/** 幅 48rem 未満で面を閉じている間の保存の失敗を、「コード」の上の文と点と読み上げで知らせる */
function renderSaveFailure({ link, elements, host }: Context): void {
  const save = link.report?.save;
  const hidden = host.isOpen() || host.isWide() || !save;
  const message = (hidden ? undefined : SAVE_FAILURES[save]) ?? "";
  elements.root.toggleAttribute("data-save-failed", message !== "");
  elements.saveFailure.hidden = message === "";
  // constraint: 同じ文を入れ直すと読み上げが繰り返されることがあるので、変わったときだけ替える
  if (elements.saveAlert.textContent !== message) {
    elements.saveFailure.textContent = message;
    elements.saveAlert.textContent = message;
  }
  placeAboveSaveFailure(elements);
}

/** 節のコードへのボタンを吹き出しの上に置けるように、吹き出しの高さを渡す */
function placeAboveSaveFailure({ root, saveFailure }: Elements): void {
  root.style.setProperty("--save-failure-height", `${saveFailure.offsetHeight}px`);
}

function preferredPane(ready: Ready, wanted: PaneId | undefined): PaneId {
  const available = ready.panes.filter((pane) => pane.available).map((pane) => pane.id);
  if (wanted && available.includes(wanted)) return wanted;
  return available.includes("editor") ? "editor" : (available[0] ?? "editor");
}

function onReady(context: Context, message: Ready): void {
  const { link, host } = context;
  const { wanted } = link;
  forgetRoom(context);
  link.wanted = undefined;
  link.ready = message;
  // constraint: 枠は ready の後、途中のときだけ install-state を送り直す
  link.installing = false;
  if (link.typing.typing) sendTyping(context);
  const focus = link.focusOnReady && host.isOpen();
  link.focusOnReady = false;
  if (!link.paneSent && !host.isWide()) {
    link.paneSent = true;
    link.pane = preferredPane(message, wanted ?? link.pane);
    send(context, { type: "show-pane", version: 1, pane: link.pane, focus });
  }
  if (host.isWide()) send(context, { type: "place-close", version: 1, inFrame: true });
  host.rerender();
}

function onReport(context: Context, report: FrameReport): void {
  const { link, host } = context;
  link.report = report;
  link.pane = report.pane;
  link.started = trackStarted(link.started, report.boot);
  if (link.started) cancelFollowing(context);
  host.rerender();
}

function onMessage(context: Context, message: FrameMessage): void {
  if (message.type === "switch-result") context.switches.settle(message);
  else if (message.type === "expand") context.host.expand();
  else if (message.type === "actions-placed") onPlaced(context, message);
  else if (message.type === "close-placed") onClosePlaced(context, message.project);
  else if (message.type === "bottom-room-placed") onRoomPlaced(context, message.project);
  else if (message.type === "close-pane") onClosePane(context, message.project);
  else if (message.type === "install-state") onInstallState(context, message);
  else onFrameStatus(context, message);
}

type Placed = Extract<FrameMessage, { type: "actions-placed" }>;

function onPlaced({ link, host }: Context, { project, request }: Placed): void {
  if (project !== link.shown.id || request !== link.actionsRequest) return;
  link.framePlaced = true;
  host.rerender();
}

function onClosePlaced({ link, host }: Context, project: string): void {
  if (project !== link.shown.id) return;
  link.closePlaced = true;
  host.rerender();
}

function onRoomPlaced({ link, host }: Context, project: string): void {
  if (project !== link.shown.id) return;
  link.roomPlacedBy = project;
  host.rerender();
}

function onClosePane({ link, host }: Context, project: string): void {
  if (project === link.shown.id && host.isWide()) host.close();
}

type InstallState = Extract<FrameMessage, { type: "install-state" }>;

function onInstallState({ link, host }: Context, { project, installing }: InstallState): void {
  if (project !== link.shown.id) return;
  link.installing = installing;
  host.rerender();
}

/** 切り替える前の教材の知らせは捨てる */
function onFrameStatus(context: Context, message: Ready | FrameReport): void {
  if (message.project !== context.link.shown.id) return;
  if (message.type === "ready") onReady(context, message);
  else onReport(context, message);
}

/** 検証の zod は記事の表示を遅らせるので、iframe を作るときに読み込む */
async function listen(context: Context): Promise<void> {
  const { parseFrameMessage } = await import("@fukuemon/playground-project/messages");
  listenToFrame((message) => onMessage(context, message), {
    source: () => context.link.frame?.contentWindow,
    origin: PLAYGROUND_ORIGIN,
    parse: parseFrameMessage,
  });
  context.listened = true;
}

function disconnect({ link }: Context): void {
  link.ready = undefined;
  link.report = undefined;
  link.paneSent = false;
  link.framePlaced = false;
  link.closePlaced = false;
  link.roomPlacedBy = undefined;
  link.sentRoom = undefined;
}

async function onLoad(context: Context): Promise<void> {
  disconnect(context);
  // constraint: 枠を作ってから受け口が登録されるまでに選び直した値は届かないので、load でも送る
  sendTheme(context);
  context.host.rerender();
  await context.listening;
  sendConnect(context);
}

function createFrame(context: Context, code: Code): HTMLIFrameElement {
  context.listening ??= listen(context);
  const frame = document.createElement("iframe");
  frame.src = themedSrc(code);
  frame.title = code.title;
  frame.className = "playground-embed-frame";
  // constraint: コードの実行環境は、親のページと iframe の両方が cross-origin isolated のときだけ Node の実行環境を起動する
  frame.allow = "cross-origin-isolated";
  frame.addEventListener("load", () => void onLoad(context));
  frame.addEventListener("blur", () => context.host.refitKeyboard());
  context.elements.slot.append(frame);
  return frame;
}

/** iframe の src を書き換えると履歴が増え、「戻る」が記事でなく iframe を戻すので、replace で読み替える */
function loadCode(context: Context, code: Code): void {
  const { link } = context;
  link.shown = code;
  link.wanted = undefined;
  link.focusOnReady = false;
  if (!link.frame) {
    link.frame = createFrame(context, code);
    return;
  }
  // constraint: 次の枠が読み込まれるまで前の画面が残るので、記事の「✕」と 2 つ並ばないよう、先に枠の「✕」を消させる
  if (link.ready && context.host.isWide()) {
    send(context, { type: "place-close", version: 1, inFrame: false });
  }
  disconnect(context);
  renderDismiss(context);
  context.elements.root.removeAttribute("data-room-in-frame");
  link.frame.title = code.title;
  link.frame.contentWindow?.location.replace(themedSrc(code));
}

/** 書き換えを捨てて切り替えるかを確認する */
function confirmDiscard({ elements }: Context, reason: string): Promise<boolean> {
  const { dialog, discardReason } = elements;
  discardReason.textContent = reason;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "discard"), {
      once: true,
    });
  });
}

const prepare = (context: Context) =>
  context.switches.request((requestId) =>
    send(context, { type: "prepare-switch", version: 1, requestId }),
  );

function cancelFollowing(context: Context): void {
  if (context.link.following === undefined) return;
  context.link.following = undefined;
  context.switches.cancel();
}

/** 切り替える、訪問者が確認を取り消した、確認を出さずに切り替えない、のどれか */
type Leaving = "leave" | "cancelled" | "stay";

async function askLeaving(context: Context, reason: string): Promise<Leaving> {
  return (await confirmDiscard(context, reason)) ? "leave" : "cancelled";
}

/** 保存を終えるか確認を取ってから、切り替えてよいかを返す */
async function mayLeave(context: Context, action: "prepare" | "confirm"): Promise<Leaving> {
  if (action === "confirm") return askLeaving(context, UNCONFIRMED);
  const answer = await prepare(context);
  if (answer.result === "ready") return "leave";
  if (answer.result === "confirm") return askLeaving(context, answer.reason);
  if (answer.result === "timeout") return askLeaving(context, UNCONFIRMED);
  return "stay";
}

/** 読み進めによる切り替えを取り消し、選んだ教材への切り替え方を返す */
function decideSwitch(context: Context, code: Code): ReturnType<typeof requestSwitch> {
  context.link.following = undefined;
  context.switches.cancel();
  return requestSwitch({
    frame: frameState(context),
    shownId: context.link.shown.id,
    targetId: code.id,
  });
}

/** 指定のペインを出す。接続していないときは、`ready` の後に送る。`focus` は、そのときにペインへフォーカスを移すか */
function requestPane(context: Context, wanted: PaneId, focus: boolean): void {
  const { link } = context;
  link.focusOnReady = !link.ready && focus;
  if (!link.ready) {
    link.wanted = wanted;
    return;
  }
  link.pane = preferredPane(link.ready, wanted);
  send(context, { type: "show-pane", version: 1, pane: link.pane, focus: false });
}

type Opening = {
  code: Code;
  opener: HTMLElement;
  /** 訪問者が押したボタンが `opener` と違うときのボタン */
  pressed?: HTMLElement;
  wanted?: PaneId | undefined;
  /** 接続の後に `wanted` のペインへフォーカスを移すか */
  focusOnReady?: boolean;
};

function revealCode(context: Context, { opener, wanted, focusOnReady = false }: Opening): void {
  if (wanted) requestPane(context, wanted, focusOnReady);
  context.host.show(opener);
}

/**
 * 訪問者が選んだ教材を開く。起動を始めた後の別の教材は、保存を終えるか確認を取ってから読み込む。
 */
async function openCode(context: Context, opening: Opening): Promise<void> {
  const { link, host } = context;
  const { code, opener } = opening;
  const action = decideSwitch(context, code);
  if (action === "prepare" || action === "confirm") {
    link.choosing += 1;
    const leaving = await mayLeave(context, action).finally(() => {
      link.choosing -= 1;
    });
    if (leaving === "cancelled") {
      // constraint: Safari はクリックでボタンにフォーカスを移さず、ダイアログを閉じても戻らないので、移す
      // constraint: 確認を待つ間のスクロールで「コードへ」が消えるか別の教材に替わるので、そのときは本文のボタンに移す
      const kept = link.reading.id === code.id && opening.pressed?.getClientRects().length;
      // constraint: 全面の面の背後の本文は inert でフォーカスを受けないので、面の上端の取っ手に移す
      const body = opener.closest("[inert]") ? context.elements.grab : opener;
      ((kept ? opening.pressed : undefined) ?? body).focus({ preventScroll: true });
      return;
    }
    if (leaving === "stay") {
      // constraint: blocked は枠が自分の確認を出しているので、面を開いて見えるようにする
      if (action === "prepare" && !link.following) host.show(opener);
      return;
    }
    loadCode(context, code);
    link.held = false;
  } else if (action === "load") {
    loadCode(context, code);
  }
  revealCode(context, opening);
}

/** 読み進めによる切り替え。保存できないときと消えるデータがあるときは、確認を出さずに止めてボタンを出す */
async function followTo(context: Context, code: Code): Promise<void> {
  const { link } = context;
  if (link.following === code.id) return;
  link.following = code.id;
  const answer = await prepare(context);
  if (answer.result === "superseded") return;
  link.following = undefined;
  if (link.started) return;
  if (answer.result === "ready") loadCode(context, code);
  else link.held = true;
  context.host.rerender();
}

/** 読んでいる節を受けて、教材の ID か枠の教材を替えるか、節のコードへのボタンを出す */
function follow(context: Context, reading: Code): void {
  const { link } = context;
  link.reading = reading;
  const action = followSection({
    frame: frameState(context),
    shownId: link.shown.id,
    readingId: reading.id,
    choosing: link.choosing > 0,
  });
  if (action === "select") link.shown = reading;
  if (action === "navigate" && !link.held) void followTo(context, reading);
  else cancelFollowing(context);
  renderConnection(context);
}

function pressPane(context: Context, button: HTMLButtonElement): void {
  const { link, host, elements } = context;
  const id = paneIdOf(button);
  if (button.getAttribute("aria-disabled") === "true") {
    button.focus();
    elements.why.textContent = find(elements.root, `#article-why-${id}`).textContent;
    elements.why.hidden = false;
    return;
  }
  hideWhy(context);
  if (!link.ready) {
    if (host.isOpen()) return;
    const code = link.frame ? link.shown : link.reading;
    void openCode(context, { code, opener: button, wanted: "editor", focusOnReady: true });
    return;
  }
  link.wanted = undefined;
  link.pane = id;
  host.show(button);
  send(context, { type: "show-pane", version: 1, pane: id, focus: true });
}

function watchPaneButtons(context: Context): void {
  const { elements } = context;
  elements.openCode.addEventListener("click", () => pressPane(context, elements.openCode));
  for (const button of elements.paneButtons) {
    button.addEventListener("click", () => pressPane(context, button));
    button.addEventListener("focus", () => {
      if (button.getAttribute("aria-disabled") !== "true") return hideWhy(context);
      const id = button.dataset["barPane"];
      elements.why.textContent = find(elements.root, `#article-why-${id}`).textContent;
      elements.why.hidden = false;
    });
    button.addEventListener("blur", () => hideWhy(context));
  }
}

/** 本文にある保存のキーはブラウザに渡し、バーと面の記事側の部品にあるときだけ枠に保存を要求する */
function watchSaveKey(context: Context): void {
  const { elements, link } = context;
  document.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    if (event.key.toLowerCase() !== "s" || !link.ready || elements.dialog.open) return;
    if (!elements.root.contains(document.activeElement)) return;
    event.preventDefault();
    send(context, { type: "save", version: 1 });
  });
}

function watchActions(context: Context): void {
  const { elements, host, codes, link } = context;
  elements.save.addEventListener("click", () => send(context, { type: "save", version: 1 }));
  elements.run.addEventListener("click", () => {
    if (elements.run.getAttribute("aria-disabled") !== "true") {
      send(context, { type: "run", version: 1 });
    }
  });
  elements.offer.addEventListener("click", () => {
    const target = codes.find((code) => code.id === link.reading.id) ?? link.reading;
    const opener = bodyButton(target);
    const opening = { code: target, opener: opener ?? elements.offer, pressed: elements.offer };
    void openCode(context, opening).then(() => host.rerender());
  });
}

/** 面の側から使う操作 */
export type Connection = {
  frame: () => HTMLIFrameElement | undefined;
  /** 開いている教材の、本文の「エディタで開く」 */
  shownButton: () => HTMLElement | null;
  open: (code: Code, opener: HTMLElement) => void;
  follow: (reading: Code) => void;
  render: () => void;
  reconnect: () => void;
  setTyping: (typing: Typing) => void;
};

/**
 * 記事の枠の接続を使えるようにする。
 *
 * @param root - 記事の面とバーを置く要素
 * @param codes - 本文の埋め込みの教材を、文書の順に並べる。1 つ以上要る
 * @param host - 面の開閉と大きさの操作
 * @returns 面の側から使う操作
 * @example
 * const connection = createConnection(root, codes, host);
 */
export function createConnection(
  root: HTMLElement,
  codes: [Code, ...Code[]],
  host: PaneHost,
): Connection {
  const [first] = codes;
  const context: Context = {
    elements: readElements(root),
    host,
    codes,
    switches: createSwitchRequests(),
    listening: undefined,
    listened: false,
    link: {
      frame: undefined,
      shown: first,
      reading: first,
      ready: undefined,
      report: undefined,
      installing: false,
      started: false,
      held: false,
      pane: undefined,
      wanted: undefined,
      focusOnReady: false,
      paneSent: false,
      actionsRequest: 0,
      framePlaced: false,
      closePlaced: false,
      roomPlacedBy: undefined,
      sentRoom: undefined,
      following: undefined,
      typing: { typing: false, hideFileTabs: false },
      choosing: 0,
    },
  };
  watchPaneButtons(context);
  // constraint: 画面の幅で吹き出しの行の数が変わる
  new ResizeObserver(() => placeAboveSaveFailure(context.elements)).observe(
    context.elements.saveFailure,
  );
  // constraint: 文字の大きさと「保存」「実行」の有無で、バーの高さが変わる
  new ResizeObserver(() => sendBottomRoom(context)).observe(context.elements.dock);
  watchSaveKey(context);
  watchActions(context);
  document.documentElement.addEventListener(THEME_CHANGE, () => sendTheme(context));
  matchMedia(LOW_WINDOW).addEventListener("change", () => sendWindowHeight(context));
  matchMedia(LOW_NARROW).addEventListener("change", () => {
    sendPlaceActions(context);
    host.rerender();
  });
  return {
    frame: () => context.link.frame,
    shownButton: () => bodyButton(context.link.shown),
    open: (code, opener) =>
      void openCode(context, { code, opener, wanted: host.isWide() ? undefined : "editor" }),
    follow: (reading) => follow(context, reading),
    render: () => renderConnection(context),
    reconnect: () => sendConnect(context),
    setTyping: (typing) => setTyping(context, typing),
  };
}
