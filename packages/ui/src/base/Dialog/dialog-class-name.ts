import { clsx } from "clsx";
import styles from "./Dialog.module.css";

/** Dialog の部分ごとのクラス名。 */
export type DialogClassNames = Readonly<
  Record<"dialog" | "stroke" | "content" | "header" | "title" | "close" | "body", string>
>;

/**
 * Dialog と同じ見た目のクラス名を返す。
 * React を配らない Astro のページに素の `<dialog>` を置くときに使う。開閉は呼び出す側が持つ。
 *
 * @returns 部分ごとの CSS Modules のクラス名
 * @example
 * ```ts
 * const { dialog, content } = dialogClassNames();
 * ```
 */
export const dialogClassNames = (): DialogClassNames => ({
  dialog: clsx(styles["dialog"]),
  stroke: clsx(styles["stroke"]),
  content: clsx(styles["content"]),
  header: clsx(styles["header"]),
  title: clsx(styles["title"]),
  close: clsx(styles["close"]),
  body: clsx(styles["body"]),
});
