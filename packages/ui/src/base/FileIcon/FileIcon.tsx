import { clsx } from "clsx";

/** ファイルの系統。印の `data-icon` に書く。 */
export type FileKind = "code" | "document" | "data" | "other";

const CODE = new Set([
  "js",
  "mjs",
  "cjs",
  "jsx",
  "ts",
  "tsx",
  "py",
  "go",
  "rs",
  "sh",
  "css",
  "html",
]);
const DOCUMENT = new Set(["md", "mdx", "txt"]);
const DATA = new Set(["json", "yaml", "yml", "toml", "env"]);

export function fileKindOf(name: string): FileKind {
  const extension = name.includes(".") ? (name.split(".").at(-1)?.toLowerCase() ?? "") : "";
  if (CODE.has(extension)) return "code";
  if (DOCUMENT.has(extension)) return "document";
  if (DATA.has(extension)) return "data";
  return "other";
}

/** 拡張子ごとの印の文字と色。画面仕様書の .fig の印に合わせる（docs/adr/0091-flush-panes-in-playground.md）。 */
const BADGES: Record<string, { label: string; color: string }> = {
  ts: { label: "TS", color: "text-code-function" },
  tsx: { label: "TS", color: "text-code-function" },
  js: { label: "JS", color: "text-code-function" },
  jsx: { label: "JS", color: "text-code-function" },
  mjs: { label: "JS", color: "text-code-function" },
  cjs: { label: "JS", color: "text-code-function" },
  html: { label: "<>", color: "text-code-keyword" },
  css: { label: "#", color: "text-code-type" },
  json: { label: "{}", color: "text-code-number" },
  go: { label: "GO", color: "text-code-type" },
  mod: { label: "M", color: "text-code-comment" },
  sql: { label: "DB", color: "text-code-number" },
  md: { label: "MD", color: "text-code-comment" },
};

const badgeOf = (name: string) => {
  const extension = name.includes(".") ? (name.split(".").at(-1)?.toLowerCase() ?? "") : "";
  return (
    BADGES[extension] ?? {
      label: extension.slice(0, 2).toUpperCase(),
      color: "text-code-comment",
    }
  );
};

export type FileIconProps = {
  kind: "file" | "directory";
  /** ファイルの名前。拡張子から系統を決める。 */
  name?: string;
  /** ディレクトリが開いているか。開閉で形が変わる。 */
  isOpen?: boolean;
};

/**
 * ファイルとディレクトリの印。読み上げからは外す。
 * ディレクトリは自前の SVG で、開閉で形が変わる。
 * ファイルは、拡張子を表す 1〜2 字の印を、コードの色で描く。印の文字は、拡張子ごとに違うので、色だけで分けない。
 */
export function FileIcon({ kind, name = "", isOpen = false }: FileIconProps) {
  if (kind === "file") {
    const badge = badgeOf(name);
    return (
      <svg
        aria-hidden="true"
        className={clsx("shrink-0 select-none", badge.color)}
        data-icon={fileKindOf(name)}
        height="20"
        viewBox="0 0 16 16"
        width="20"
      >
        <text
          dominantBaseline="central"
          fill="currentColor"
          fontFamily="var(--font-mono)"
          fontSize="7"
          fontWeight="700"
          textAnchor="middle"
          x="8"
          y="8"
        >
          {badge.label}
        </text>
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="shrink-0 text-text-secondary"
      data-icon={isOpen ? "directory-open" : "directory"}
      fill="none"
      height="20"
      stroke="currentColor"
      strokeLinecap="square"
      strokeLinejoin="miter"
      strokeWidth="1.25"
      viewBox="0 0 16 16"
      width="20"
    >
      <path
        d={
          isOpen
            ? "M1.5 3.5h4.5l1.5 1.5h6v2M4 7h11.5l-2.5 6.5H1.5V3.5"
            : "M1.5 3.5h4.5l1.5 1.5h7v8h-13z"
        }
      />
    </svg>
  );
}
