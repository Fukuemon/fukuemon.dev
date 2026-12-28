import codeTheme from "./code-theme.gen.json";

type CodeColors = (typeof codeTheme)["light"];

/** コードのテーマの名前。Expressive Code は名前を `[data-theme='<名前>']` のセレクタに使う。 */
export type CodeThemeName = "light" | "dark";

/** VS Code の形式のテーマ。Expressive Code と Shiki が読む。 */
export type VsCodeTheme = {
  name: CodeThemeName;
  type: CodeThemeName;
  colors: Record<string, string>;
  tokenColors: { scope: string[]; settings: { foreground: string; fontStyle?: string } }[];
};

/** 端末の 16 色の、色のキー、明るい色のキー、VS Code の色名の末尾 */
const ANSI_KEYS = [
  ["black", "brightBlack", "Black"],
  ["red", "brightRed", "Red"],
  ["green", "brightGreen", "Green"],
  ["yellow", "brightYellow", "Yellow"],
  ["blue", "brightBlue", "Blue"],
  ["magenta", "brightMagenta", "Magenta"],
  ["cyan", "brightCyan", "Cyan"],
  ["white", "brightWhite", "White"],
] as const;

/**
 * 生成したコードの色（code-theme.gen.json）から、VS Code の形式のテーマを作る（packages/ui/adr/code-colors-from-tokens.md）。
 * コメントは斜体、キーワードは太字にし、色だけで字句の種類を分けない。
 *
 * @param name - コードの色のテーマの名前
 * @returns name を名前と種類に持ち、エディタと端末の色と、字句の色を持つ VS Code の形式のテーマ
 * @example
 * ```tsx
 * const theme = toVsCodeTheme("dark");
 * ```
 */
export function toVsCodeTheme(name: CodeThemeName): VsCodeTheme {
  const c: CodeColors = codeTheme[name];
  const ansi = Object.fromEntries(
    ANSI_KEYS.flatMap(([key, bright, suffix]) => [
      [`terminal.ansi${suffix}`, c.ansi[key]],
      [`terminal.ansiBright${suffix}`, c.ansi[bright]],
    ]),
  );
  return {
    name,
    type: name,
    colors: {
      "editor.background": c.surface,
      "editor.foreground": c.text,
      "terminal.background": c.surface,
      "terminal.foreground": c.text,
      ...ansi,
    },
    tokenColors: [
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: c.comment, fontStyle: "italic" },
      },
      {
        scope: ["keyword", "storage", "storage.type", "storage.modifier", "keyword.operator.new"],
        settings: { foreground: c.keyword, fontStyle: "bold" },
      },
      {
        scope: ["string", "string.regexp", "punctuation.definition.string"],
        settings: { foreground: c.string },
      },
      {
        scope: ["constant.numeric", "constant.language", "constant.character"],
        settings: { foreground: c.number },
      },
      {
        scope: ["entity.name.function", "support.function", "meta.function-call"],
        settings: { foreground: c.function },
      },
      {
        scope: [
          "entity.name.type",
          "entity.name.class",
          "support.type",
          "support.class",
          "entity.name.tag",
          "support.type.property-name.json",
        ],
        settings: { foreground: c.type },
      },
    ],
  };
}
