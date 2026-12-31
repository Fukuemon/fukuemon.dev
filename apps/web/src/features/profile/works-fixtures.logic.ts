import { parseWorks, type Work, type Works } from "./works.logic";

const SAMPLE_IMAGE = "/og/default.png";

const SAMPLE_WORK_ENTRIES: readonly Work[] = [
  {
    id: "garden-notes",
    title: "水墨の庭ノート",
    description:
      "季節と時間帯で色が変わる個人の技術サイトです。縦スクロールで本文と背景の景色を合わせて読めます。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "水墨の庭ノートの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/garden-notes",
    technologies: ["Astro", "TypeScript", "Three.js"],
  },
  {
    id: "browser-sql-lab",
    title: "ブラウザ SQL 実験室",
    description:
      "ブラウザだけで PostgreSQL のクエリと実行計画を試せる学習環境です。記事の図と連動して挙動を確かめられます。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "ブラウザ SQL 実験室の画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/browser-sql-lab",
    technologies: ["React", "PGlite", "SQL"],
  },
  {
    id: "diagram-canvas",
    title: "設計図キャンバス",
    description: "構成図とフロー図をブラウザ上で編集し、記事へそのまま埋め込めるツールです。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "設計図キャンバスの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/diagram-canvas",
    technologies: ["TypeScript", "SVG", "IndexedDB"],
  },
  {
    id: "token-inspector",
    title: "トークン点検ツール",
    description:
      "配色のコントラスト比と文字サイズの規則をまとめて検査する CLI です。ライトとダークの両方を自動で検証します。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "トークン点検ツールの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/token-inspector",
    technologies: ["Node.js", "Style Dictionary", "CSS Modules"],
  },
  {
    id: "font-subsetter",
    title: "和文フォント分割ビルド",
    description:
      "配信する HTML とスクリプトから使用文字を抽出し、最小限の woff2 を生成します。初回の描画待ちを抑える仕組みです。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "和文フォント分割ビルドの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/font-subsetter",
    technologies: ["Astro", "subset-font", "parse5"],
  },
  {
    id: "http-trace-viewer",
    title: "HTTP 通信ビューアー",
    description: "記事内のサンプルサーバーへの要求と応答を時系列で観察できるパネルです。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "HTTP 通信ビューアーの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/http-trace-viewer",
    technologies: ["React", "Hono", "WebContainers"],
  },
  {
    id: "slide-deck-builder",
    title: "Markdown スライド作成器",
    description:
      "見出し単位でスライドを組み、キーボード操作で発表できる静的ページを出力します。余白と配色の規則を共通化しています。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "Markdown スライド作成器の画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/slide-deck-builder",
    technologies: ["TypeScript", "Markdown", "CSS"],
  },
  {
    id: "go-wasm-runner",
    title: "Go WASM テストランナー",
    description: "Go の標準テストを Web Worker 上の WASM で動かし、結果を一覧表示します。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "Go WASM テストランナーの画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/go-wasm-runner",
    technologies: ["Go", "WebAssembly", "Web Worker"],
  },
  {
    id: "accessibility-audit-kit",
    title: "キーボード操作チェック集",
    description:
      "フォーカスの輪、押せる領域、ハイコントラスト表示をブラウザで検証するテスト一式です。回帰を自動で検知します。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "キーボード操作チェック集の画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/accessibility-audit-kit",
    technologies: ["Playwright", "Vitest", "WCAG 2.2"],
  },
  {
    id: "farm-field-log",
    title: "圃場作業ログ試作",
    description:
      "屋外の狭い画面でも片手で作業記録を残せる入力画面の試作です。大きな押しやすさとオフライン保存を重視しました。",
    images: [
      {
        kind: "single",
        src: SAMPLE_IMAGE,
        alt: "圃場作業ログ試作の画面見本",
        width: 1200,
        height: 630,
      },
    ],
    href: "https://example.com/works/farm-field-log",
    technologies: ["TypeScript", "PWA", "IndexedDB"],
  },
];

const THREE_WORKS_COUNT = 3;

/** 件数 0・3・10 の検証用データ */
export const WORK_FIXTURES: Readonly<{ empty: Works; three: Works; ten: Works }> = {
  empty: parseWorks([]),
  three: parseWorks(SAMPLE_WORK_ENTRIES.slice(0, THREE_WORKS_COUNT)),
  ten: parseWorks(SAMPLE_WORK_ENTRIES),
};
