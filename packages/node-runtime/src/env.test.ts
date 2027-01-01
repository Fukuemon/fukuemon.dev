import { describe, expect, it } from "vitest";

import { visitorEnv } from "./env";

const npm = {
  npm_config_registry: "http://registry.npmjs.org/",
  npm_config_fetch_retries: "1",
  npm_config_audit: "false",
  npm_config_fund: "false",
};

const files = {
  portsFile: "/tmp/r/ports.json",
  httpTraceFile: "/tmp/r/http-trace.cjs",
  consoleTraceFile: "/tmp/r/console-trace.cjs",
  keepAliveFile: "/tmp/r/keep-alive.cjs",
};

describe("visitorEnv", () => {
  it("DB を使わないときは、ポートの URL を書くファイル、HTTP とコンソールを記録する preload、npm の registry と再試行と audit と fund の設定を渡す", () => {
    expect(visitorEnv({ database: false, ...files })).toStrictEqual({
      PLAYGROUND_PORTS_FILE: "/tmp/r/ports.json",
      NODE_OPTIONS: "--require /tmp/r/http-trace.cjs --require /tmp/r/console-trace.cjs",
      ...npm,
    });
  });

  it("DB を使うときは、docs/adr/shared-pglite.md の接続先と、終了させない preload を足す", () => {
    expect(visitorEnv({ database: true, ...files })).toStrictEqual({
      PLAYGROUND_PORTS_FILE: "/tmp/r/ports.json",
      NODE_OPTIONS:
        "--require /tmp/r/http-trace.cjs --require /tmp/r/console-trace.cjs --require /tmp/r/keep-alive.cjs",
      PGHOST: "/tmp",
      PGUSER: "postgres",
      PGDATABASE: "postgres",
      ...npm,
      DATABASE_URL: "postgres://postgres@%2Ftmp/postgres",
    });
  });
});
