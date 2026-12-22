import { patchWebSocket } from "./ws-shim";

if (window.parent !== window) {
  window.WebSocket = patchWebSocket(window.WebSocket, {
    origin: location.origin,
    href: location.href,
    parent: window.parent,
  });
}
