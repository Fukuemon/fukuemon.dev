import { PGlite } from "@electric-sql/pglite";

import { withLosslessJson } from "../lossless-json";
import { type FromWorker, type ToWorker, createHandler } from "./handler";

/** 画面へ送る。tsconfig に WebWorker の lib を足すと DOM の lib と衝突するので、DOM の lib の型のまま、送る値の型を決める */
const post = (message: FromWorker): void => globalThis.postMessage(message);

const handle = createHandler(async (dataDir) => {
  const pg = await PGlite.create(dataDir === undefined ? undefined : `idb://${dataDir}`);
  return {
    exec: withLosslessJson(pg).exec,
    execProtocolRaw: (message) => pg.execProtocolRaw(message),
    isInTransaction: () => pg.isInTransaction(),
    close: () => pg.close(),
  };
}, post);
globalThis.addEventListener("message", (event: MessageEvent<ToWorker>) => {
  void handle(event.data);
});
