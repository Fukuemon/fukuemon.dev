import { createPreviewFetch } from "./sw";

declare const self: ServiceWorkerGlobalScope;

const IDENTIFY_TIMEOUT_MS = 1000;
const RESPONSE_TIMEOUT_MS = 30_000;

const handle = createPreviewFetch({
  origin: self.location.origin,
  listWindows: () => self.clients.matchAll({ type: "window", includeUncontrolled: true }),
  findClient: (id) => self.clients.get(id),
  identifyTimeoutMs: IDENTIFY_TIMEOUT_MS,
  responseTimeoutMs: RESPONSE_TIMEOUT_MS,
});

// 新しい版を、開いているプレビューを閉じるのを待たずに有効にする
self.addEventListener("install", () => void self.skipWaiting());

self.addEventListener("fetch", (event) => {
  const response = handle(event);
  if (response !== undefined) event.respondWith(response);
});
