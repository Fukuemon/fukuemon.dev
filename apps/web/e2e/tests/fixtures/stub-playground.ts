import type { Page } from "@playwright/test";

/** play.fukuemon.dev への通信に空のページを返す。E2E は手元で流すので、配信した先のツールの画面には行かない */
export const stubPlayground = (page: Page) =>
  page.route("https://play.fukuemon.dev/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stub</title>" }),
  );

/** 受け取ったメッセージの data を、1 件ずつ並べて出すページを返す。記事の枠に読み込めるように、cross-origin isolation のヘッダを付ける */
export const stubPlaygroundReceiver = (page: Page) =>
  page.route("https://play.fukuemon.dev/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
      body: '<!doctype html><title>stub</title><ul></ul><script>addEventListener("message",(event)=>{const item=document.createElement("li");item.textContent=JSON.stringify(event.data);document.querySelector("ul").append(item)})</script>',
    }),
  );

/** 接続したスタブの枠の振る舞い。`switchAnswer` の silent は応答しない */
export type StubFrame = {
  switchAnswer?: "ready" | "confirm" | "blocked" | "silent";
  /** SQL のペインを持つ教材にする */
  sql?: boolean;
  /** 本物の枠が保存の状態の変化を伝えるように、切り替えの確認の応答の前に `state` を送る */
  stateOnPrepare?: boolean;
  /** 「保存」と「実行」を帯に出せる枠にする。manual は応答せず、要求の番号を window.stubRequests に残す */
  placesActions?: boolean | "manual";
  /** ログを使えるペインにする */
  logAvailable?: boolean;
  /** `connect` に応答せず、window.stubReady() で `ready` を返す */
  holdReady?: boolean;
  /** 「✕」を帯に出せる枠にする。押すと `close-pane` を送る。manual は `close-placed` を返さない */
  placesClose?: boolean | "manual";
  /** 下のバーが覆う高さを受け取ったと知らせる枠にする */
  placesRoom?: boolean;
  /** `focus` が true の `show-pane` で、入力欄にフォーカスを移す */
  focusEditor?: boolean;
};

/** 切り替えの確認の理由 */
export const STUB_REASON = "SQL で書き換えた DB が消えます。";

/** ログが使えない理由 */
export const STUB_LOG_REASON = "この教材はログを出しません。";

const connectedBody = ({
  switchAnswer: answer = "ready",
  sql = false,
  stateOnPrepare = false,
  placesActions = false,
  placesClose = false,
  logAvailable = false,
  holdReady = false,
  placesRoom = false,
  focusEditor = false,
}: StubFrame) => `<!doctype html><html lang="ja"><meta charset="utf-8"><title>stub</title>
<div><h1>スタブの枠</h1><button type="button" id="close" aria-label="コードの画面を閉じる" hidden>×</button><textarea aria-label="コード"></textarea><ul></ul></div>
<script>
const project = new URLSearchParams(location.search).get("project");
let article;
let pane = "editor";
let boot = "idle";
const send = (message) => article.source.postMessage({ version: 1, ...message }, article.origin);
const state = () => send({ type: "state", project, pane, boot, running: false, canRun: true, save: "saved" });
window.stubSend = send;
window.stubRequests = [];
window.stubPlaced = (request) => send({ type: "actions-placed", project, request });
window.stubBoot = (value) => { boot = value; state(); };
const ready = () => {
  send({ type: "ready", project, panes: [
    { id: "editor", available: true },
    { id: "preview", available: true },
    ${logAvailable ? '{ id: "log", available: true }' : '{ id: "log", available: false, reason: "' + STUB_LOG_REASON + '" }'},
    { id: "terminal", available: true },
    ...(${sql} ? [{ id: "sql", available: true }] : []),
  ] });
  state();
};
window.stubReady = ready;
const close = document.querySelector("#close");
close.addEventListener("click", () => send({ type: "close-pane", project }));
addEventListener("message", (event) => {
  article = event;
  const { type, requestId } = event.data;
  const item = document.createElement("li");
  item.textContent = JSON.stringify(event.data);
  document.querySelector("ul").append(item);
  if (type === "connect") close.hidden = true;
  if (type === "connect" && !${holdReady}) ready();
  if (type === "place-actions" && event.data.inFrame) {
    window.stubRequests.push(event.data.request);
    if (${placesActions === true}) send({ type: "actions-placed", project, request: event.data.request });
  }
  if (type === "place-close" && ${placesClose !== false}) {
    close.hidden = !event.data.inFrame;
    if (event.data.inFrame && ${placesClose === true}) send({ type: "close-placed", project });
  }
  if (type === "show-pane") {
    pane = event.data.pane;
    if (${focusEditor} && event.data.focus) document.querySelector("textarea").focus();
    state();
  }
  if (type === "set-bottom-room" && ${placesRoom}) send({ type: "bottom-room-placed", project });
  if (type === "run") { boot = "ready"; state(); }
  if (type === "prepare-switch" && ${stateOnPrepare}) state();
  if (type === "prepare-switch" && "${answer}" !== "silent") {
    send({ type: "switch-result", requestId, result: "${answer}", ...("${answer}" === "confirm" ? { reason: "${STUB_REASON}" } : {}) });
  }
});
</script></html>`;

/** 接続の取り決めに沿って応答する枠を返す。受け取ったメッセージは一覧に並ぶ */
export const stubConnectedPlayground = (page: Page, frame: StubFrame = {}) =>
  page.route("https://play.fukuemon.dev/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
      body: connectedBody(frame),
    }),
  );

/** 次のページへのリンクと入力欄を持つページを返す */
export const stubPlaygroundForm = (page: Page) =>
  page.route("https://play.fukuemon.dev/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      headers: {
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
      body: '<!doctype html><title>stub</title><a href="/next">次のページ</a><label>メモ<input></label>',
    }),
  );
