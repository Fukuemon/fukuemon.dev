import { relayPort, SCOPE_PATH, SERVICE_WORKER_PATH } from "../protocol";
import { waitForActivation } from "./activation";
import { startRelay } from "./relay";

const port = relayPort(location.pathname);
const frame = document.querySelector("iframe");
const toolOrigin = document.documentElement.dataset["toolOrigin"];

if (port !== undefined && frame !== null && toolOrigin !== undefined) {
  const relayId = crypto.randomUUID();
  // 内側の iframe の最初の遷移の Referer に識別子を載せ、Service Worker が同じポートのタブを見分ける
  history.replaceState(null, "", `?r=${relayId}`);
  startRelay({
    origin: location.origin,
    port,
    relayId,
    allowedOrigins: [toolOrigin],
    parent: window.parent,
    frame,
    page: window,
    workers: navigator.serviceWorker,
    activated: navigator.serviceWorker
      .register(SERVICE_WORKER_PATH, { scope: SCOPE_PATH })
      .then(waitForActivation),
  });
}
