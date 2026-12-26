/** `npm run` を通さずに Vite を起動する読み替え。npm を挟むと、起動が約 2.5 秒遅い。 */

const VITE_BIN = "node_modules/vite/bin/vite.js";
// constraint: シェルが解釈する文字を含むスクリプトは、npm に任せる
const SHELL_CHARACTERS = /[;&|<>`$()'"\\*?~#={}[\]\n]/;

/** 実行するコマンド名と引数の組。 */
export type Command = { command: string; args: readonly string[] };

const scriptsOf = (packageJson: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(packageJson);
    if (typeof parsed !== "object" || parsed === null || !("scripts" in parsed)) return {};
    const { scripts } = parsed;
    return typeof scripts === "object" && scripts !== null ? { ...scripts } : {};
  } catch {
    return {};
  }
};

/**
 * `npm run <script>` が単純な `vite ...` で、Vite の実行ファイルがあるときは、node で直接起動するコマンドを返す。
 * ほかは、受けたコマンドをそのまま返す。pre と post のスクリプトがあるときも、npm に任せる。
 *
 * @param original - 元の起動コマンドと引数
 * @param packageJson - 作業ディレクトリの `package.json` の文字列。読めないときは undefined
 * @param hasViteBin - `node_modules/vite/bin/vite.js` が存在するか
 * @returns 読み替えたコマンド、または元の `original`
 */
export function toDirectVite(
  original: Command,
  packageJson: string | undefined,
  hasViteBin: boolean,
): Command {
  const [verb, name, separator, ...extra] = original.args;
  if (original.command !== "npm" || verb !== "run" || name === undefined) return original;
  if (separator !== undefined && separator !== "--") return original;
  if (packageJson === undefined || !hasViteBin) return original;
  const scripts = scriptsOf(packageJson);
  const script = scripts[name];
  if (scripts[`pre${name}`] !== undefined || scripts[`post${name}`] !== undefined) return original;
  if (typeof script !== "string" || SHELL_CHARACTERS.test(script)) return original;
  const [program, ...rest] = script.trim().split(/\s+/);
  if (program !== "vite") return original;
  return { command: "node", args: [VITE_BIN, ...rest, ...extra] };
}
