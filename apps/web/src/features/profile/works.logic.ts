import { z } from "astro/zod";

const MIN_SENTENCES = 1;
const MAX_SENTENCES = 2;
const WORK_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const RELATIVE_PATH_PATTERN = /^\/(?!\/)\S+$/;
const HTTPS_URL_PATTERN = /^https:\/\/\S+$/;

const FOURTH_WORK_INDEX = 3;
const SEVENTH_WORK_INDEX = 6;
/** 狭い画面で作品が多いときに、庭が見える間を後ろに置く 0 始まりの位置（4 件目と 7 件目） */
const GARDEN_GAP_AFTER_INDICES: readonly number[] = [FOURTH_WORK_INDEX, SEVENTH_WORK_INDEX];

/**
 * 説明文に含まれる文の数を返す。
 * 句点や終端記号で区切り、末尾に記号が無い 1 文も 1 として数える。
 *
 * @param text - 対象の説明文
 * @returns 文の数。空白だけの文字列は 0
 * @example
 * countSentences("1 文目です。2 文目です。") // => 2
 */
export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  return trimmed
    .split(/[。.!?！？]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "").length;
}

const isSafeLink = (value: string): boolean =>
  RELATIVE_PATH_PATTERN.test(value) || HTTPS_URL_PATTERN.test(value);

/** ポートフォリオに載せる 1 件の作品の schema */
export const workSchema = z
  .object({
    id: z.string().regex(WORK_ID_PATTERN, "作品の ID は半角英小文字・数字・ハイフンで書く"),
    title: z.string().trim().min(1, "作品のタイトルが空である"),
    description: z
      .string()
      .trim()
      .min(1, "作品の説明が空である")
      .refine(
        (value) => {
          const count = countSentences(value);
          return count >= MIN_SENTENCES && count <= MAX_SENTENCES;
        },
        { message: "作品の説明は 1〜2 文で書く" },
      ),
    image: z
      .object({
        src: z
          .string()
          .trim()
          .refine(isSafeLink, "画像のパスはサイト内の相対パスか https:// の URL にする"),
        alt: z.string().trim().min(1, "画像の代替テキストが空である"),
      })
      .readonly(),
    href: z
      .string()
      .trim()
      .refine(isSafeLink, "作品のリンクはサイト内の相対パスか https:// の URL にする"),
    technologies: z
      .array(z.string().trim().min(1, "技術名が空である"))
      .min(1, "使った技術を 1 つ以上書く")
      .readonly(),
  })
  .readonly();

/** 作品一覧の schema。ID の重複も止める */
export const worksSchema = z
  .array(workSchema)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
    "作品の ID が重複している",
  )
  .readonly();

/** ポートフォリオに載せる 1 件の作品 */
type Work = z.infer<typeof workSchema>;

/** 作品一覧の配列 */
export type Works = readonly Work[];

/**
 * 作品一覧の入力を schema で検証し、検証済みの作品一覧を返す。
 *
 * @param input - 検証する作品一覧の入力
 * @returns 検証済みの作品一覧
 * @example
 * parseWorks([]) // => []
 */
export function parseWorks(input: unknown): Works {
  return worksSchema.parse(input);
}

/**
 * 狭い画面で作品が多いときに、指定した位置の後ろに庭が見える間を置くかを返す。
 * 4 件目（index 3）と 7 件目（index 6）の後ろに作品が続く場合だけ true を返す。
 *
 * @param index - 作品の 0 始まりの位置
 * @param total - 作品の総件数
 * @returns 後ろに庭が見える間を置くなら true
 * @example
 * hasGardenGapAfter(3, 10) // => true
 */
export function hasGardenGapAfter(index: number, total: number): boolean {
  return index + 1 < total && GARDEN_GAP_AFTER_INDICES.includes(index);
}

/** 本番のトップに載せる作品一覧。1 件目を足すまでは空にし、整備中の文を表示する */
export const works: Works = parseWorks([]);

const SAMPLE_IMAGE = "/og/default.png";

const SAMPLE_WORK_ENTRIES: readonly Work[] = [
  {
    id: "garden-notes",
    title: "水墨の庭ノート",
    description:
      "季節と時間帯で色が変わる個人の技術サイトです。縦スクロールで本文と背景の景色を合わせて読めます。",
    image: { src: SAMPLE_IMAGE, alt: "水墨の庭ノートの画面見本" },
    href: "https://example.com/works/garden-notes",
    technologies: ["Astro", "TypeScript", "Three.js"],
  },
  {
    id: "browser-sql-lab",
    title: "ブラウザ SQL 実験室",
    description:
      "ブラウザだけで PostgreSQL のクエリと実行計画を試せる学習環境です。記事の図と連動して挙動を確かめられます。",
    image: { src: SAMPLE_IMAGE, alt: "ブラウザ SQL 実験室の画面見本" },
    href: "https://example.com/works/browser-sql-lab",
    technologies: ["React", "PGlite", "SQL"],
  },
  {
    id: "diagram-canvas",
    title: "設計図キャンバス",
    description: "構成図とフロー図をブラウザ上で編集し、記事へそのまま埋め込めるツールです。",
    image: { src: SAMPLE_IMAGE, alt: "設計図キャンバスの画面見本" },
    href: "https://example.com/works/diagram-canvas",
    technologies: ["TypeScript", "SVG", "IndexedDB"],
  },
  {
    id: "token-inspector",
    title: "トークン点検ツール",
    description:
      "配色のコントラスト比と文字サイズの規則をまとめて検査する CLI です。ライトとダークの両方を自動で検証します。",
    image: { src: SAMPLE_IMAGE, alt: "トークン点検ツールの画面見本" },
    href: "https://example.com/works/token-inspector",
    technologies: ["Node.js", "Style Dictionary", "CSS Modules"],
  },
  {
    id: "font-subsetter",
    title: "和文フォント分割ビルド",
    description:
      "配信する HTML とスクリプトから使用文字を抽出し、最小限の woff2 を生成します。初回の描画待ちを抑える仕組みです。",
    image: { src: SAMPLE_IMAGE, alt: "和文フォント分割ビルドの画面見本" },
    href: "https://example.com/works/font-subsetter",
    technologies: ["Astro", "subset-font", "parse5"],
  },
  {
    id: "http-trace-viewer",
    title: "HTTP 通信ビューアー",
    description: "記事内のサンプルサーバーへの要求と応答を時系列で観察できるパネルです。",
    image: { src: SAMPLE_IMAGE, alt: "HTTP 通信ビューアーの画面見本" },
    href: "https://example.com/works/http-trace-viewer",
    technologies: ["React", "Hono", "WebContainers"],
  },
  {
    id: "slide-deck-builder",
    title: "Markdown スライド作成器",
    description:
      "見出し単位でスライドを組み、キーボード操作で発表できる静的ページを出力します。余白と配色の規則を共通化しています。",
    image: { src: SAMPLE_IMAGE, alt: "Markdown スライド作成器の画面見本" },
    href: "https://example.com/works/slide-deck-builder",
    technologies: ["TypeScript", "Markdown", "CSS"],
  },
  {
    id: "go-wasm-runner",
    title: "Go WASM テストランナー",
    description: "Go の標準テストを Web Worker 上の WASM で動かし、結果を一覧表示します。",
    image: { src: SAMPLE_IMAGE, alt: "Go WASM テストランナーの画面見本" },
    href: "https://example.com/works/go-wasm-runner",
    technologies: ["Go", "WebAssembly", "Web Worker"],
  },
  {
    id: "accessibility-audit-kit",
    title: "キーボード操作チェック集",
    description:
      "フォーカスの輪、押せる領域、ハイコントラスト表示をブラウザで検証するテスト一式です。回帰を自動で検知します。",
    image: { src: SAMPLE_IMAGE, alt: "キーボード操作チェック集の画面見本" },
    href: "https://example.com/works/accessibility-audit-kit",
    technologies: ["Playwright", "Vitest", "WCAG 2.2"],
  },
  {
    id: "farm-field-log",
    title: "圃場作業ログ試作",
    description:
      "屋外の狭い画面でも片手で作業記録を残せる入力画面の試作です。大きな押しやすさとオフライン保存を重視しました。",
    image: { src: SAMPLE_IMAGE, alt: "圃場作業ログ試作の画面見本" },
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
