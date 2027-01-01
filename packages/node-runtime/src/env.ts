import { DATABASE_SOCKET_PATH } from "./backend";

const socketDirectory = DATABASE_SOCKET_PATH.slice(0, DATABASE_SOCKET_PATH.lastIndexOf("/"));

/**
 * 訪問者のプロセスとシェルに渡す環境変数。実行環境が自分で起動するプロセスには渡さない (packages/node-runtime/adr/runtime-files-outside-workdir.md)。
 * HTTP とコンソールを記録する preload を、全ての訪問者のプロセスに読ませる (docs/adr/record-http-and-console.md)。
 * ゲストは registry に接続できないので、npm の取り直しを止めて、すぐ失敗させる。
 * DB を使うときは、接続先と、Unix ドメインソケットに接続している間はプロセスを終了させない preload を足す (docs/adr/shared-pglite.md)。
 *
 * @param options - DB 接続の有無と、ゲスト内に配置した preload・ポート情報の絶対パス
 * @returns プロセスに渡す環境変数のマップ
 */
export function visitorEnv(options: {
  database: boolean;
  portsFile: string;
  httpTraceFile: string;
  consoleTraceFile: string;
  keepAliveFile: string;
}): Record<string, string> {
  const traces = `--require ${options.httpTraceFile} --require ${options.consoleTraceFile}`;
  if (!options.database) {
    return {
      PLAYGROUND_PORTS_FILE: options.portsFile,
      NODE_OPTIONS: traces,
      npm_config_fetch_retries: "0",
    };
  }
  return {
    PLAYGROUND_PORTS_FILE: options.portsFile,
    NODE_OPTIONS: `${traces} --require ${options.keepAliveFile}`,
    PGHOST: socketDirectory,
    PGUSER: "postgres",
    PGDATABASE: "postgres",
    npm_config_fetch_retries: "0",
    DATABASE_URL: `postgres://postgres@${encodeURIComponent(socketDirectory)}/postgres`,
  };
}
