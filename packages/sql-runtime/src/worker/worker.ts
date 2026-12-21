import { PGlite } from "@electric-sql/pglite";

import { withLosslessJson } from "../lossless-json";
import { type FromWorker, type ToWorker, createHandler } from "./handler";

// tsconfig に WebWorker の lib を足すと DOM の lib と衝突するので、使う 2 つだけを型にする
const scope = globalThis as unknown as {
  postMessage: (message: FromWorker) => void;
  addEventListener: (type: "message", listener: (event: MessageEvent<ToWorker>) => void) => void;
};

const handle = createHandler(async (dataDir) => {
  const pg = await PGlite.create(dataDir === undefined ? undefined : `idb://${dataDir}`);
  return {
    exec: withLosslessJson(pg).exec,
    execProtocolRaw: (message) => pg.execProtocolRaw(message),
    isInTransaction: () => pg.isInTransaction(),
  };
}, scope.postMessage.bind(scope));
scope.addEventListener("message", (event) => {
  void handle(event.data);
});
