/**
 * エディタの上に、開いているファイルのプロジェクトのルートからのパスを「›」でつないで出す。
 * 幅が足りないときは、ファイルの名前を残し、手前のディレクトリの名前を「…」で切る。
 */
export function Breadcrumbs({ path }: { path: string }) {
  const segments = path.split("/");
  const last = segments.length - 1;
  return (
    <ol
      aria-label="ファイルのパス"
      className="flex shrink-0 items-center gap-1.5 overflow-hidden border-b border-border/60 bg-surface-pane px-3 py-1 font-sans text-compact whitespace-nowrap text-text-secondary"
      data-testid="playground-code-breadcrumbs"
    >
      {segments.map((segment, index) => (
        <li
          className={
            index === last
              ? "flex shrink-0 items-center gap-1.5"
              : "flex min-w-0 items-center gap-1.5"
          }
          key={segments.slice(0, index + 1).join("/")}
        >
          {index > 0 && <span aria-hidden="true">›</span>}
          <span className={index === last ? "text-text" : "truncate"}>{segment}</span>
        </li>
      ))}
    </ol>
  );
}
