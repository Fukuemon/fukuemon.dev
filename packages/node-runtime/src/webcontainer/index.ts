import { WebContainer, type WebContainerProcess } from "@webcontainer/api";

import {
  type BackendFiles,
  type BackendInstance,
  type BackendProcess,
  type DirectoryItem,
  type RuntimeBackend,
} from "../backend";
import consoleTraceSource from "../guest/console-trace.cjs?raw";
import consoleValueSource from "../guest/console-value.cjs?raw";
import httpTraceSource from "../guest/http-trace.cjs?raw";
import keepAliveSource from "../guest/keep-alive.cjs?raw";
import type { OpenPort, TerminalSize } from "../types";
import { spawnOptions, visitorEnv } from "./env";
import { toBackendError } from "./errors";
import { portOfOrigin } from "./preview-origin";
import { toTree } from "./tree";

/** 実行環境が追加するファイルは、訪問者の作業ディレクトリの外に置く (packages/node-runtime/adr/runtime-files-outside-workdir.md)。 */
const RUNTIME_DIRECTORY = "/tmp/fukuemon-playground";
const PORTS_FILE = `${RUNTIME_DIRECTORY}/ports.json`;
const HTTP_TRACE_FILE = `${RUNTIME_DIRECTORY}/http-trace.cjs`;
const CONSOLE_TRACE_FILE = `${RUNTIME_DIRECTORY}/console-trace.cjs`;
// console-trace.cjs が、同じディレクトリから require する
const CONSOLE_VALUE_FILE = `${RUNTIME_DIRECTORY}/console-value.cjs`;
const KEEP_ALIVE_FILE = `${RUNTIME_DIRECTORY}/keep-alive.cjs`;
const SCRIPTS_DIRECTORY = `${RUNTIME_DIRECTORY}/scripts`;

// プレビューは WebContainers が割り当てる別の origin で開くので、同じ origin の権限を渡しても、このページには届かない
const PREVIEW_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-modals allow-popups";
const PREVIEW_ALLOW = "cross-origin-isolated";

const DEFAULT_TERMINAL: TerminalSize = { cols: 80, rows: 24 };

function toBackendProcess(process: WebContainerProcess): BackendProcess {
  const listeners = new Set<(chunk: string) => void>();
  let piping = false;
  const writer = process.input.getWriter();
  return {
    output: {
      subscribe: (onChunk) => {
        listeners.add(onChunk);
        // 最初の購読で読み始める。読み始めるより前の出力は、ストリームに残る
        if (!piping) {
          piping = true;
          void process.output
            .pipeTo(
              new WritableStream({
                write: (chunk) => {
                  for (const listener of listeners) listener(chunk);
                },
              }),
            )
            .catch(() => undefined);
        }
        return () => listeners.delete(onChunk);
      },
    },
    write: (data) => void writer.write(data).catch(() => undefined),
    resize: (size) => process.resize(size),
    kill: () => process.kill(),
    exit: process.exit,
  };
}

const rethrow = (error: unknown) => {
  throw toBackendError(error);
};

function createBackendFiles(container: WebContainer): BackendFiles {
  const fs = container.fs;
  return {
    list: async (directory) => {
      const items = await fs
        .readdir(directory === "" ? "." : directory, { withFileTypes: true })
        .catch(rethrow);
      return items.map(
        (item): DirectoryItem => ({
          name: item.name,
          // WebContainers の Dirent には isSymbolicLink が無く、リンクは isFile も isDirectory も false を返す
          kind: item.isDirectory() ? "directory" : item.isFile() ? "file" : "other",
        }),
      );
    },
    readFile: (path) => fs.readFile(path).catch(rethrow),
    writeFile: (path, contents) => fs.writeFile(path, contents),
    mkdir: async (path) => {
      await fs.mkdir(path, { recursive: true });
    },
    rename: (from, to) => fs.rename(from, to),
    remove: (path) => fs.rm(path, { recursive: true, force: true }),
    watch: (onChange) => {
      const watcher = fs.watch(".", { recursive: true }, (_, filename) => {
        onChange([typeof filename === "string" ? filename : new TextDecoder().decode(filename)]);
      });
      return () => watcher.close();
    },
  };
}

/**
 * 作業ディレクトリの外に、ファイルを書く。
 * packages/node-runtime/adr/runtime-files-outside-workdir.md の試作と同じく、実行環境の中の Node で書く。WebContainers のファイルの API で作業ディレクトリの外に書けるかは、確かめていない。
 * 値は環境変数で渡す。WebContainers は、改行を含む環境変数の値を、最初の行で切るので、中身は base64 の 1 行にする。
 */
async function writeOutside(container: WebContainer, path: string, contents: string) {
  const script =
    "const fs=require('fs'),p=require('path');" +
    "fs.mkdirSync(p.dirname(process.env.TARGET),{recursive:true});" +
    "fs.writeFileSync(process.env.TARGET,Buffer.from(process.env.CONTENTS,'base64'))";
  const bytes = new TextEncoder().encode(contents);
  const process = await container.spawn("node", ["-e", script], {
    env: {
      TARGET: path,
      CONTENTS: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")),
    },
    output: false,
  });
  const code = await process.exit;
  if (code !== 0) throw new Error(`${path} を書けない: ${code}`);
}

function createPorts(container: WebContainer) {
  const open = new Map<number, string>();
  const listeners = new Set<(ports: readonly OpenPort[]) => void>();
  let writing = Promise.resolve();

  const publish = () => {
    const ports = [...open.entries()]
      .sort(([a], [b]) => a - b)
      .map(
        ([port, url]): OpenPort => ({ port, url, sandbox: PREVIEW_SANDBOX, allow: PREVIEW_ALLOW }),
      );
    for (const listener of listeners) listener(ports);
    const contents = JSON.stringify(Object.fromEntries(open));
    // 書き込みの順を、通知の順にそろえる
    writing = writing
      .then(() => writeOutside(container, PORTS_FILE, contents))
      .catch(() => undefined);
  };

  const unsubscribe = container.on("port", (port, type, url) => {
    if (type === "open") open.set(port, url);
    else open.delete(port);
    publish();
  });

  return {
    ready: () => writeOutside(container, PORTS_FILE, "{}"),
    ports: {
      subscribe: (onChange: (ports: readonly OpenPort[]) => void) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
      // constraint: プレビューのメッセージは origin で見分けるので、iframe の窓は使わない
      attachPreview: () => () => undefined,
    },
    previewMessages: {
      subscribe: (onMessage: (message: unknown, port: number) => void) => {
        const receive = (event: MessageEvent) => {
          const port = portOfOrigin(open, event.origin);
          if (port !== undefined) onMessage(event.data, port);
        };
        globalThis.addEventListener("message", receive);
        return () => globalThis.removeEventListener("message", receive);
      },
    },
    dispose: unsubscribe,
  };
}

/** WebContainers で動く実行環境。WebContainers を import するのは、このファイルだけである (packages/node-runtime/DesignDoc.md)。 */
export const webContainerBackend: RuntimeBackend = {
  isSupported: async () =>
    globalThis.crossOriginIsolated === true
      ? { supported: true }
      : { supported: false, reason: "not-isolated" },
  boot: async ({ files, previewScript, database }): Promise<BackendInstance> => {
    const container = await WebContainer.boot({ coep: "require-corp", workdirName: "project" });
    try {
      await container.mount(toTree(files));
      // ファイルごとに node を起動するので、順に待たずに並べる。ディレクトリは recursive で作るので、同時に作っても失敗しない
      await Promise.all([
        writeOutside(container, HTTP_TRACE_FILE, httpTraceSource),
        writeOutside(container, CONSOLE_VALUE_FILE, consoleValueSource),
        writeOutside(container, CONSOLE_TRACE_FILE, consoleTraceSource),
        ...(database ? [writeOutside(container, KEEP_ALIVE_FILE, keepAliveSource)] : []),
      ]);
      // 登録できなくても、プレビューの記録が欠けるだけなので、起動は続ける (packages/node-runtime/DesignDoc.md)
      await container.setPreviewScript(previewScript).catch(() => undefined);
      const env = visitorEnv({
        database,
        portsFile: PORTS_FILE,
        httpTraceFile: HTTP_TRACE_FILE,
        consoleTraceFile: CONSOLE_TRACE_FILE,
        keepAliveFile: KEEP_ALIVE_FILE,
      });
      const ports = createPorts(container);
      await ports.ready();
      return {
        files: createBackendFiles(container),
        spawn: async (command, args, options = {}) =>
          toBackendProcess(
            await container.spawn(command, [...args], spawnOptions(options, env, DEFAULT_TERMINAL)),
          ),
        spawnShell: async (options = {}) =>
          toBackendProcess(
            await container.spawn("jsh", [], spawnOptions(options, env, DEFAULT_TERMINAL)),
          ),
        ports: ports.ports,
        previewMessages: ports.previewMessages,
        writeScript: async (name, contents) => {
          const path = `${SCRIPTS_DIRECTORY}/${name}`;
          await writeOutside(container, path, contents);
          return path;
        },
        teardown: async () => {
          ports.dispose();
          container.teardown();
        },
      };
    } catch (cause) {
      container.teardown();
      throw cause;
    }
  },
};
