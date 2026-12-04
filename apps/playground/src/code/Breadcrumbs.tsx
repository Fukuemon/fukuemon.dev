/** エディタの上に、開いているファイルのプロジェクトのルートからのパスを「›」でつないで出す。 */
export function Breadcrumbs({ path }: { path: string }) {
  const segments = path.split("/");
  return (
    <nav
      aria-label="ファイルのパス"
      className="shrink-0 overflow-hidden border-b border-border/60 bg-surface-pane px-3 py-1 font-sans text-compact text-text-secondary"
      data-testid="playground-code-breadcrumbs"
    >
      <ol className="flex items-center gap-1.5 whitespace-nowrap">
        {segments.map((segment, index) => (
          <li className="flex items-center gap-1.5" key={segments.slice(0, index + 1).join("/")}>
            {index > 0 && <span aria-hidden="true">›</span>}
            <span
              aria-current={index === segments.length - 1 ? "location" : undefined}
              className={index === segments.length - 1 ? "text-text" : undefined}
            >
              {segment}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
