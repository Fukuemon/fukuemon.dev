/**
 * 表の各セルに、その列の見出しを data-label として写す。
 * 狭い幅で表を縦の並びにする tables.css が、セルの前に列の名前を出すのに使う。
 * 文書のサイトのページごとに読み込む。
 */
(() => {
  const label = () => {
    for (const table of document.querySelectorAll(".md-typeset table:not([class])")) {
      const names = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      for (const row of table.querySelectorAll("tbody tr")) {
        for (const cell of row.cells) {
          const name = names[cell.cellIndex];
          if (name) cell.dataset.label = name;
        }
      }
    }
  };
  // constraint: ページを切り替える機能（navigation.instant）は、ページを読み直さずに本文を差し替える。document$ は差し替えのたびと最初のページで通知する
  if (typeof document$ === "undefined") label();
  else document$.subscribe(label);
})();
