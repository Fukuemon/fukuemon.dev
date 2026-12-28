import { clsx } from "clsx";

import styles from "./FileIcon.module.css";

const EXTENSION_LABEL_LENGTH = 2;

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

/** 名前の最後の「.」の後の拡張子から、ファイルの印の系統を決める。大文字と小文字は区別せず、当てはまらないときは `other` を返す。 */
export function fileKindOf(name: string): FileKind {
  const extension = name.includes(".") ? (name.split(".").at(-1)?.toLowerCase() ?? "") : "";
  if (CODE.has(extension)) return "code";
  if (DOCUMENT.has(extension)) return "document";
  if (DATA.has(extension)) return "data";
  return "other";
}

/** 拡張子ごとの印の文字と色。画面仕様書の .fig の印に合わせる（packages/ui/design/components.md）。 */
const BADGES: Record<string, { label: string; color: string | undefined }> = {
  ts: { label: "TS", color: styles["function"] },
  tsx: { label: "TS", color: styles["function"] },
  js: { label: "JS", color: styles["function"] },
  jsx: { label: "JS", color: styles["function"] },
  mjs: { label: "JS", color: styles["function"] },
  cjs: { label: "JS", color: styles["function"] },
  html: { label: "<>", color: styles["keyword"] },
  css: { label: "#", color: styles["type"] },
  json: { label: "{}", color: styles["number"] },
  go: { label: "GO", color: styles["type"] },
  mod: { label: "M", color: styles["comment"] },
  sql: { label: "DB", color: styles["number"] },
  md: { label: "MD", color: styles["comment"] },
};

const badgeOf = (name: string) => {
  const extension = name.includes(".") ? (name.split(".").at(-1)?.toLowerCase() ?? "") : "";
  return (
    BADGES[extension] ?? {
      label: extension.slice(0, EXTENSION_LABEL_LENGTH).toUpperCase(),
      color: styles["comment"],
    }
  );
};

/** FileIcon の props。name は kind が file のとき、isOpen は directory のときだけ使う。 */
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
        className={clsx(styles["icon"], badge.color)}
        data-icon={fileKindOf(name)}
        height="20"
        viewBox="0 0 16 16"
        width="20"
      >
        <text
          dominantBaseline="central"
          fill="currentColor"
          className={styles["label"]}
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
      className={clsx(styles["icon"], styles["directory"])}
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
