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
