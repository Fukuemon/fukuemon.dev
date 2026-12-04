import { clsx } from "clsx";
import { type ReactNode, createContext, use, useId } from "react";

export type TableProps = {
  /** 表の題。`<caption>` に出し、横に送る枠の名前にもする。 */
  caption: string;
  children: ReactNode;
  /** compact は、セルの余白を上下 2px、左右 8px、文字を 13px にする。コードを動かす画面に使う（apps/playground/adr/0009-dense-text-and-targets.md）。 */
  density?: "default" | "compact";
  /**
   * grid は、セルを縦と横の罫で区切り、見出しのセルを `surface-subtle` の面にし、表の幅を中身に合わせる。SQL の結果のような、行と列を目で追うデータに使う。
   * 行の見出しのセルは、行の番号のような補助の値として、薄い文字で描く。
   */
  variant?: "default" | "grid";
  /** `<caption>` に付ける `data-testid`。 */
  captionTestId?: string;
};

type TableStyle = { density: "default" | "compact"; variant: "default" | "grid" };

const StyleContext = createContext<TableStyle>({ density: "default", variant: "default" });

/** セルの文字の寄せ。end は、数の列のように右にそろえる。 */
export type TableCellAlign = "start" | "end";

const cellClassName = ({ density, variant }: TableStyle, align: TableCellAlign) =>
  clsx(
    align === "end" ? "text-right" : "text-left",
    "align-top",
    density === "compact" ? "px-2 py-0.5" : "px-4 py-2",
    variant === "grid" && "border-r border-b border-border",
  );

/**
 * 同じ項目を持つ行を並べる表。DADS のテーブルを元にする。Table.Header、Table.Body、Table.Row、Table.HeaderCell、Table.Cell で組む。
 * 幅に収まらない表は横に送る。送る枠は、キーボードで送れるよう Tab のキーの順に入れ、表の題を名前にする。
 */
export function Table({
  caption,
  children,
  density = "default",
  variant = "default",
  captionTestId,
}: TableProps) {
  const captionId = useId();
  return (
    <section
      aria-labelledby={captionId}
      className="scroll-fade-end overflow-x-auto focus-visible:focus-ring"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 横に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
      tabIndex={0}
    >
      <table
        className={clsx(
          "text-text",
          variant === "grid"
            ? "w-max border-separate border-spacing-0 border-t border-l border-border"
            : "w-full border-collapse",
          density === "compact" ? "text-body-compact" : "text-body-dense",
        )}
      >
        <caption
          className={clsx("text-left font-bold", density === "compact" ? "pb-1" : "pb-2")}
          data-testid={captionTestId}
          id={captionId}
        >
          {caption}
        </caption>
        <StyleContext value={{ density, variant }}>{children}</StyleContext>
      </table>
    </section>
  );
}

function TableHeader({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return (
    <thead className={variant === "grid" ? undefined : "border-t-2 border-text *:border-text"}>
      {children}
    </thead>
  );
}

function TableBody({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return (
    <tbody className={variant === "grid" ? "*:hover:*:bg-surface-subtle" : undefined}>
      {children}
    </tbody>
  );
}

function TableRow({ children }: { children: ReactNode }) {
  const { variant } = use(StyleContext);
  return <tr className={variant === "grid" ? undefined : "border-b border-border"}>{children}</tr>;
}

export type TableHeaderCellProps = {
  children: ReactNode;
  /** col は列の見出し、row は行の見出しである。 */
  scope?: "col" | "row";
  align?: TableCellAlign;
};

function TableHeaderCell({ children, scope = "col", align = "start" }: TableHeaderCellProps) {
  const style = use(StyleContext);
  const grid = style.variant === "grid";
  return (
    <th
      className={clsx(
        cellClassName(style, align),
        grid && "bg-surface-subtle",
        grid && scope === "row" ? "font-normal text-text-secondary" : "font-bold",
        grid && scope === "col" && "border-b-text",
      )}
      scope={scope}
    >
      {children}
    </th>
  );
}

export type TableCellProps = { children: ReactNode; align?: TableCellAlign };

function TableCell({ children, align = "start" }: TableCellProps) {
  return <td className={cellClassName(use(StyleContext), align)}>{children}</td>;
}

Table.Header = TableHeader;
Table.Body = TableBody;
Table.Row = TableRow;
Table.HeaderCell = TableHeaderCell;
Table.Cell = TableCell;
