import { Button, Notice, Select, Table } from "@fukuemon/ui";
import type { SqlResult } from "@fukuemon/sql-runtime";
import { useState } from "react";

import { DEFAULT_PAGE_SIZE, PAGE_SIZES, type PageSize, tablePage } from "./result";

/** 行の結果を、左に行の番号の列を置いた格子の表にし、1 ページの行の数とページ送りを添える。 */
export function RowsTable({ result }: { result: SqlResult }) {
  const [pageSize, setPageSize] = useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(0);
  const range = tablePage(result, pageSize, page);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {result.truncated && (
        <Notice density="compact" title="結果の行を切りました" tone="warning">
          全体の {result.totalRows.toLocaleString()} 行のうち、先頭の{" "}
          {result.rows.length.toLocaleString()} 行を表示しています。
        </Notice>
      )}
      <Table
        density="compact"
        caption={`結果（${result.totalRows.toLocaleString()} 行）`}
        captionTestId="playground-code-sql-count"
        variant="grid"
      >
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell align="end">
              <span aria-hidden="true">#</span>
              <span className="sr-only">行の番号</span>
            </Table.HeaderCell>
            {range.columns.map((column) => (
              <Table.HeaderCell align={column.numeric ? "end" : "start"} key={column.key}>
                {column.name}
              </Table.HeaderCell>
            ))}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {range.rows.map((row) => (
            <Table.Row key={row.key}>
              <Table.HeaderCell align="end" scope="row">
                <span className="font-mono">{row.number.toLocaleString()}</span>
              </Table.HeaderCell>
              {row.cells.map((cell, column) => (
                <Table.Cell align={range.columns[column]?.numeric ? "end" : "start"} key={cell.key}>
                  <span
                    className={
                      cell.isNull
                        ? "font-mono whitespace-pre text-text-secondary italic"
                        : "font-mono whitespace-pre"
                    }
                  >
                    {cell.text}
                  </span>
                </Table.Cell>
              ))}
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          data-testid="playground-code-sql-page-size"
          density="compact"
          label="1 ページの行"
          onChange={(event) => {
            setPageSize(Number(event.target.value) as PageSize);
            setPage(0);
          }}
          value={pageSize}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </Select>
        {range.pages > 1 && (
          <div className="flex items-center gap-2" data-testid="playground-code-sql-pager">
            <Button
              disabled={range.page === 0}
              onClick={() => setPage(range.page - 1)}
              size="XS"
              variant="secondary"
            >
              前のページ
            </Button>
            <span className="text-body-compact text-text">
              {range.page + 1} / {range.pages}
            </span>
            <Button
              disabled={range.page === range.pages - 1}
              onClick={() => setPage(range.page + 1)}
              size="XS"
              variant="secondary"
            >
              次のページ
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
