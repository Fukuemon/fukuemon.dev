import { PGlite } from "@electric-sql/pglite";

import { withLosslessJson } from "../lossless-json";
import { type FromWorker, type ToWorker, createHandler } from "./handler";

// tsconfig に WebWorker の lib を足すと DOM の lib と衝突するので、DOM の lib の型のまま、送る値と受ける値の型だけを決める
const post = (message: FromWorker): void => globalThis.postMessage(message);

const handle = createHandler(async (dataDir) => {
  const pg = await PGlite.create(dataDir === undefined ? undefined : `idb://${dataDir}`);
  return {
    exec: withLosslessJson(pg).exec,
    execProtocolRaw: (message) => pg.execProtocolRaw(message),
    isInTransaction: () => pg.isInTransaction(),
  };
}, post);
globalThis.addEventListener("message", (event: MessageEvent<ToWorker>) => {
  void handle(event.data);
});
