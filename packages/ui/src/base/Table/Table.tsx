import { clsx } from "clsx";
import { type ReactNode, createContext, use, useId } from "react";

import type { ElementMark } from "../element-mark";
import styles from "./Table.module.css";

/** Table の props。caption は必ず渡す。density と variant は省くと default で、中の Table の部品にも適用する。 */
export type TableProps = {
  /** 表の題。`<caption>` に出し、横に送る枠の名前にもする。 */
  caption: string;
  children: ReactNode;
  /** compact は、セルの余白を上下 2px（grid では上下 4px）、左右 8px、文字を 13px にする。コードを動かす画面に使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
  /**
   * grid は、セルを縦と横の罫で区切り、見出しのセルを `surface-subtle` の面にし、表の幅を中身に合わせる。SQL の結果のような、行と列を目で追うデータに使う。
   * 行の見出しのセルは、行の番号のような補助の値として、薄い文字で描く。
   */
  variant?: "default" | "grid";
  /** `<caption>` に付ける `data-testid`。 */
  captionTestId?: string;
  /** `<caption>` に付ける構成要素の目印。 */
  captionMark?: ElementMark | undefined;
};

type TableStyle = { density: "default" | "compact"; variant: "default" | "grid" };

const StyleContext = createContext<TableStyle>({ density: "default", variant: "default" });

/** セルの文字の寄せ。end は、数の列のように右にそろえる。 */
export type TableCellAlign = "start" | "end";

const cellClassName = ({ density, variant }: TableStyle, align: TableCellAlign) =>
  clsx(
    styles["cell"],
    density === "compact" && styles["cellCompact"],
    variant === "grid" && styles["cellGrid"],
    align === "end" && styles["cellEnd"],
  );

/**
 * 同じ項目を持つ行を並べる表。DADS のテーブルを元にする。Table.Header、Table.Body、Table.Row、Table.HeaderCell、Table.Cell で組む。
 * 幅に収まらない表は横に送る。送る枠は、キーボードで送れるよう Tab のキーの順に入れ、表の題を名前にする。
 *
 * @param props - 題、行と、表の形
 * @returns `<table>` を入れた、横に送る枠の `<section>` 要素
 * @example
 * ```tsx
 * <Table caption="結果">
 *   <Table.Header>
 *     <Table.Row>
 *       <Table.HeaderCell>id</Table.HeaderCell>
 *     </Table.Row>
 *   </Table.Header>
 *   <Table.Body>
 *     <Table.Row>
 *       <Table.Cell align="end">1</Table.Cell>
 *     </Table.Row>
 *   </Table.Body>
 * </Table>
 * ```
 */
export function Table({
  caption,
  children,
  density = "default",
  variant = "default",
  captionTestId,
  captionMark,
}: TableProps) {
  const captionId = useId();
  return (
    <section
      aria-labelledby={captionId}
      className={styles["frame"]}
      data-focus-ring="outer"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 横に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
      tabIndex={0}
    >
      <table
        className={clsx(
          styles["table"],
          variant === "grid" && styles["tableGrid"],
          density === "compact" && styles["tableCompact"],
        )}
      >
        <caption
          className={clsx(styles["caption"], density === "compact" && styles["captionCompact"])}
          data-testid={captionTestId}
          {...captionMark}
          id={captionId}
        >
          {caption}
        </caption>
        <StyleContext value={{ density, variant }}>{children}</StyleContext>
      </table>
    </section>
  );
}

/**
 * Table.Header。列の見出しの行をまとめる。Table の直下に置き、罫の形は Table の variant に従う。
 *
 * @param props - 見出しの Table.Row
 * @returns `<thead>` 要素
 */
function TableHeader({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return (
    <thead className={variant === "grid" ? undefined : styles["headDefault"]}>{children}</thead>
  );
}

/**
 * Table.Body。本文の行をまとめる。Table の直下に置き、罫の形は Table の variant に従う。
 *
 * @param props - 本文の Table.Row
 * @returns `<tbody>` 要素
 */
function TableBody({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return <tbody className={variant === "grid" ? styles["bodyGrid"] : undefined}>{children}</tbody>;
}

/**
 * Table.Row。表の 1 行。Table.Header か Table.Body の中に置き、罫の形は Table の variant に従う。
 *
 * @param props - 行に並べる Table.HeaderCell と Table.Cell
 * @returns `<tr>` 要素
 */
function TableRow({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return <tr className={variant === "grid" ? undefined : styles["rowDefault"]}>{children}</tr>;
}

/** Table.HeaderCell の props。scope を省くと col、align を省くと start になる。 */
export type TableHeaderCellProps = {
  children: ReactNode;
  /** col は列の見出し、row は行の見出しである。 */
  scope?: "col" | "row";
  align?: TableCellAlign;
};

/**
 * Table.HeaderCell。列か行の見出しのセル。余白と罫は Table の density と variant に従う。
 *
 * @param props - 中身、見出しの向き（省くと col）、文字の寄せ（省くと start）
 * @returns `<th>` 要素
 */
function TableHeaderCell({ children, scope = "col", align = "start" }: TableHeaderCellProps) {
  const style = use(StyleContext);
  const grid = style.variant === "grid";
  return (
    <th
      className={clsx(
        cellClassName(style, align),
        styles["headerCell"],
        grid && styles["headerCellGrid"],
        grid && scope === "row" && styles["headerCellGridRow"],
        grid && scope === "col" && styles["headerCellGridCol"],
      )}
      scope={scope}
    >
      {children}
    </th>
  );
}

/** Table.Cell の props。align を省くと start になる。 */
export type TableCellProps = { children: ReactNode; align?: TableCellAlign };

/**
 * Table.Cell。本文のセル。余白と罫は Table の density と variant に従う。
 *
 * @param props - 中身と、文字の寄せ（省くと start）
 * @returns `<td>` 要素
 */
function TableCell({ children, align = "start" }: TableCellProps) {
  return <td className={cellClassName(use(StyleContext), align)}>{children}</td>;
}

Table.Header = TableHeader;
Table.Body = TableBody;
Table.Row = TableRow;
Table.HeaderCell = TableHeaderCell;
Table.Cell = TableCell;
