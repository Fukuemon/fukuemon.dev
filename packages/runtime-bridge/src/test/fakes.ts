import type { ScriptProcess } from "@fukuemon/node-runtime";
import type { DatabaseStatus, WireProtocolDatabase, WireResponse } from "@fukuemon/sql-runtime";

import { RELAY_PREFIX, type RelayLine, formatRelayLine, parseRelayLine } from "../relay/protocol";

/** startScript で起動した、テストから操作する中継のプロセス。 */
function createFakeScript() {
  const listeners = new Set<(chunk: string) => void>();
  let finish: (code: number) => void = () => undefined;
  let fail: (error: unknown) => void = () => undefined;
  const written: RelayLine[] = [];
  const state = { killed: false };
  const process: ScriptProcess = {
    output: {
      subscribe: (onChunk) => {
        listeners.add(onChunk);
        return () => listeners.delete(onChunk);
      },
    },
    write: (data) => {
      const line = parseRelayLine(data);
      if (line) written.push(line);
    },
    kill: () => {
      state.killed = true;
    },
    exit: new Promise<number>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }),
  };
  return {
    process,
    written,
    state,
    listeners: () => listeners.size,
    emit: (line: RelayLine) => {
      for (const listener of listeners) listener(`${RELAY_PREFIX}${formatRelayLine(line)}`);
    },
    finish: (code: number) => finish(code),
    fail: (error: unknown) => fail(error),
  };
}

/** Node の実行環境の代わり。startScript の呼び出しを記録し、中継のプロセスを返す。 */
export function createFakeNode(script = createFakeScript()) {
  const started: { name: string; source: string; args: readonly string[] }[] = [];
  return {
    script,
    started,
    node: {
      startScript: async (name: string, source: string, args: readonly string[] = []) => {
        started.push({ name, source, args });
        return script.process;
      },
    },
  };
}

/** PGlite の代わり。exchange の応答をテストが決める。 */
export function createFakeDatabase(
  respond: (connection: string, message: Uint8Array) => Promise<WireResponse> = async (
    _,
    message,
  ) => ({ message: Uint8Array.from(message, (byte) => byte + 1) }),
) {
  const closed: string[] = [];
  const status = createFakeStatus();
  const database: WireProtocolDatabase & { status: typeof status } = {
    exchange: respond,
    close: (connection) => closed.push(connection),
    status,
  };
  return { database, closed, status };
}

/** DB の稼働状態。set で替えて、購読している側に知らせる。 */
export function createFakeStatus() {
  let value: DatabaseStatus = { kind: "ready" };
  const listeners = new Set<() => void>();
  return {
    subscribe: (onChange: () => void) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => value,
    set: (next: DatabaseStatus) => {
      value = next;
      for (const listener of listeners) listener();
    },
    listeners: () => listeners.size,
  };
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
