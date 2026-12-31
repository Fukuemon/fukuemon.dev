import type { BackendInstance, BackendProcess } from "./backend";
import { parseHttpLine } from "./http-records";
import { type RecordKind, type RecordSource, withoutRecordLines } from "./record-lines";
import { createOutputLog } from "./output";
import { type WritableStore, createStore } from "./store";
import type { NodeRuntime, ProcessHandle, ProcessInfo } from "./types";

const SHELL_NAME = "シェル";

/**
 * 実装のプロセスを、出力を記録する ProcessHandle にする。終了したら、出力の購読を外して onExit を呼ぶ。
 * 実装が exit を失敗させたときも、終了したことにする。終了コードは、異常終了を表す 1 にする。
 */
function toHandle(
  id: string,
  process: BackendProcess,
  listened: Pick<ProcessHandle, "hasListened" | "listenedPorts">,
  onExit: (code: number) => void,
) {
  const output = createOutputLog();
  const stop = process.output.subscribe(output.append);
  const exit = process.exit.catch(() => 1);
  void exit.then((code) => {
    stop();
    onExit(code);
  });
  const handle: ProcessHandle = {
    id,
    output,
    write: process.write,
    resize: process.resize,
    kill: process.kill,
    exit,
    ...listened,
  };
  return { handle, stop };
}

type Tracked = Map<string, ReturnType<typeof toHandle>>;

/** process を一覧に入れ、出力を記録する。終了したら、一覧の状態に終了コードを入れる。 */
function trackProcess(
  { list, tracked }: { list: WritableStore<readonly ProcessInfo[]>; tracked: Tracked },
  process: BackendProcess,
  info: Pick<ProcessInfo, "kind" | "name">,
  listened: Pick<ProcessHandle, "hasListened" | "listenedPorts">,
): ProcessHandle {
  const id = String(tracked.size + 1);
  const entry = toHandle(id, process, listened, (code) =>
    list.set(
      list
        .getSnapshot()
        .map((item) => (item.id === id ? { ...item, status: { kind: "exited", code } } : item)),
    ),
  );
  tracked.set(id, entry);
  list.set([...list.getSnapshot(), { id, ...info, status: { kind: "running" } }]);
  return entry.handle;
}

/** process の出力から記録の行を抜いて onRecordLine に渡し、待ち受けたポートを覚えながら、一覧に入れる。 */
function trackRecorded(
  stores: { list: WritableStore<readonly ProcessInfo[]>; tracked: Tracked },
  process: BackendProcess,
  info: Pick<ProcessInfo, "kind" | "name">,
  onRecordLine: (line: string, source: RecordSource, kind: RecordKind) => void,
): ProcessHandle {
  const ports: number[] = [];
  const filtered = withoutRecordLines(process, (line, kind) => {
    const record = kind === "http" ? parseHttpLine(line) : undefined;
    if (record?.type === "listen") ports.push(record.port);
    onRecordLine(line, info, kind);
  });
  return trackProcess(stores, filtered, info, {
    hasListened: () => ports.length > 0,
    listenedPorts: () => ports,
  });
}

/**
 * 起動したプロセスの一覧と、出力の記録。終了したプロセスも一覧に残し、出力を読める。
 *
 * @param instance - プロセスを起動するバックエンドのインスタンス
 * @param onRecordLine - プロセスの出力から抜き出した記録の行を受け取る関数
 * @returns `NodeRuntime["processes"]` の API と、全ての出力購読を止める `dispose`
 */
export function createProcesses(
  instance: BackendInstance,
  onRecordLine: (line: string, source: RecordSource, kind: RecordKind) => void,
): {
  api: NodeRuntime["processes"];
  dispose: () => void;
} {
  const list = createStore<readonly ProcessInfo[]>([]);
  const tracked: Tracked = new Map();
  const track = (process: BackendProcess, info: Pick<ProcessInfo, "kind" | "name">) =>
    trackRecorded({ list, tracked }, process, info, onRecordLine);

  return {
    api: {
      list,
      get: (id) => tracked.get(id)?.handle,
      start: async (command, args, options = {}) =>
        track(await instance.spawn(command, args, { terminal: options.terminal }), {
          kind: "command",
          name: options.name ?? [command, ...args].join(" "),
        }),
      startShell: async (options = {}) =>
        track(await instance.spawnShell({ terminal: options.terminal }), {
          kind: "shell",
          name: options.name ?? SHELL_NAME,
        }),
    },
    dispose: () => {
      for (const { stop } of tracked.values()) stop();
    },
  };
}
