import { assert, describe, expect, it } from "vitest";

import { runtimeScripts } from "./vite";

const relayMain = new URL("./src/relay/main.ts", import.meta.url).pathname;

type Load = (this: unknown, id: string) => Promise<string | null>;
type ResolveId = (this: unknown, source: string, importer: string) => Promise<string | null>;

const isLoad = (hook: unknown): hook is Load => typeof hook === "function";
const isResolveId = (hook: unknown): hook is ResolveId => typeof hook === "function";

const loadHook = () => {
  const { load } = runtimeScripts();
  assert(isLoad(load));
  return load;
};
const resolveIdHook = () => {
  const { resolveId } = runtimeScripts();
  assert(isResolveId(resolveId));
  return resolveId;
};

describe("runtimeScripts", () => {
  it("DB の中継のスクリプトを、import の無い 1 つの文字列に束ね、読んだファイルを watch する", async () => {
    const watched: string[] = [];
    const load = loadHook();
    const module = await load.call(
      { addWatchFile: (file: string) => watched.push(file) },
      `${relayMain}?bundle`,
    );
    const source = String(
      JSON.parse(module?.replace(/^export default /, "").replace(/;$/, "") ?? '""'),
    );
    expect({
      prefix: source.includes("@@fd:pg "),
      localImports: /from "\.\//.test(source),
      watchesProtocol: watched.some((file) => file.endsWith("src/relay/protocol.ts")),
    }).toStrictEqual({ prefix: true, localImports: false, watchesProtocol: true });
  });

  it("resolveId は、?bundle を付けた import を、解決したパスに ?bundle を付けて返す", async () => {
    const resolveId = resolveIdHook();
    const context = { resolve: async (source: string) => ({ id: `/abs/${source}` }) };
    expect(await resolveId.call(context, "./x.ts?bundle", "/abs/y.ts")).toBe("/abs/./x.ts?bundle");
  });

  it("resolveId は、?bundle の付かない import と、解決できない import を扱わない", async () => {
    const resolveId = resolveIdHook();
    const context = { resolve: async () => null };
    expect([
      await resolveId.call(context, "./x.ts", "/y.ts"),
      await resolveId.call(context, "./x.ts?bundle", "/y.ts"),
    ]).toStrictEqual([null, null]);
  });

  it("?bundle の付かない import は、扱わない", async () => {
    const load = loadHook();
    expect(await load.call({}, "/x.ts")).toBeNull();
  });
});
