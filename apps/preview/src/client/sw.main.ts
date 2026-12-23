/// <reference lib="webworker" />
import { createPreviewFetch } from "./sw";

declare const self: ServiceWorkerGlobalScope & {
  /** Worker がこのスクリプトの先頭で設定する、`frame-ancestors` の値。 */
  PREVIEW_FRAME_ANCESTORS?: string;
};

const IDENTIFY_TIMEOUT_MS = 1000;
const RESPONSE_TIMEOUT_MS = 30_000;

const handle = createPreviewFetch({
  origin: self.location.origin,
  frameAncestors: self.PREVIEW_FRAME_ANCESTORS ?? "'self'",
  listWindows: () => self.clients.matchAll({ type: "window", includeUncontrolled: true }),
  findClient: (id) => self.clients.get(id),
  identifyTimeoutMs: IDENTIFY_TIMEOUT_MS,
  responseTimeoutMs: RESPONSE_TIMEOUT_MS,
});

// constraint: skipWaiting が無いと、新しい版はプレビューを全て閉じるまで waiting に留まる(出典: https://www.w3.org/TR/service-workers/#dom-serviceworkerglobalscope-skipwaiting)
self.addEventListener("install", () => void self.skipWaiting());

self.addEventListener("fetch", (event) => {
  const response = handle(event);
  if (response !== undefined) event.respondWith(response);
});
