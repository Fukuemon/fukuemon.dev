import { DATABASE_SOCKET_PATH } from "./backend";

const socketDirectory = DATABASE_SOCKET_PATH.slice(0, DATABASE_SOCKET_PATH.lastIndexOf("/"));

/** 訪問者の npm の設定。ゲストから届く registry は HTTP だけである（unkernel/kernel.ts の net）。 */
const NPM_ENV = {
  npm_config_registry: "http://registry.npmjs.org/",
  npm_config_fetch_retries: "1",
  npm_config_audit: "false",
  npm_config_fund: "false",
};

/**
 * 訪問者のプロセスとシェルに渡す環境変数。実行環境が自分で起動するプロセスには渡さない (packages/node-runtime/adr/runtime-files-outside-workdir.md)。
 * HTTP とコンソールを記録する preload を、全ての訪問者のプロセスに読ませる (docs/adr/record-http-and-console.md)。
 * npm には registry の URL を渡し、取得の再試行を 1 回にして、audit と fund を無効にする。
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
      ...NPM_ENV,
    };
  }
  return {
    PLAYGROUND_PORTS_FILE: options.portsFile,
    NODE_OPTIONS: `${traces} --require ${options.keepAliveFile}`,
    PGHOST: socketDirectory,
    PGUSER: "postgres",
    PGDATABASE: "postgres",
    ...NPM_ENV,
    DATABASE_URL: `postgres://postgres@${encodeURIComponent(socketDirectory)}/postgres`,
  };
}
