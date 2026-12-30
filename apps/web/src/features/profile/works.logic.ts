import { z } from "astro/zod";
import fukuemonDevImage from "./work-fukuemon-dev.webp?url";

const MIN_SENTENCES = 1;
const MAX_SENTENCES = 2;
const WORK_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const RELATIVE_PATH_PATTERN = /^\/(?![/\\])\S*$/;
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
    .split(/[。！？]+|[.!?]+(?=\s|$)/)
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
        caption: z.string().trim().min(1, "画像の下の説明が空である").optional(),
      })
      .readonly()
      .optional(),
    href: z
      .string()
      .trim()
      .refine(isSafeLink, "作品のリンクはサイト内の相対パスか https:// の URL にする")
      .optional(),
    status: z.string().trim().min(1, "状態の語が空である").optional(),
    technologies: z
      .array(z.string().trim().min(1, "技術名が空である"))
      .min(1, "使った技術を 1 つ以上書く")
      .readonly()
      .optional(),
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
export type Work = z.infer<typeof workSchema>;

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

/** 本番のトップに載せる作品一覧。並びの順に表示し、空のときは整備中の文を表示する */
export const works: Works = parseWorks([
  {
    id: "fukuemon-dev",
    title: "fukuemon.dev",
    description:
      "季節と時間帯で変わる立体の庭と、ブラウザで Node.js、Go、SQL を動かせるプレイグラウンドを備えた、このサイトです。",
    image: { src: fukuemonDevImage, alt: "fukuemon.dev のトップの、秋の昼の庭" },
    href: "https://github.com/Fukuemon/fukuemon.dev",
    technologies: ["Astro", "React", "TypeScript", "Three.js", "Go", "Cloudflare Workers"],
  },
  {
    id: "depwalk",
    title: "depwalk",
    description:
      "Java と Spring Boot のメソッドの呼び出し元と呼び出し先を調べ、変更の影響が及ぶ範囲を確かめる CLI ツールです。v1 は未リリースです。",
    href: "https://github.com/Fukuemon/depwalk",
    technologies: ["Go", "Java"],
  },
  {
    id: "visiting-nurse-improvement",
    title: "訪問看護施設の業務改善",
    description:
      "専門学校の 2 年次に、訪問看護ステーションの業務を効率化するプロジェクトに取り組みました。",
    href: "https://youtu.be/2rlU68ikCJs",
  },
  {
    id: "agent-harness",
    title: "agent-harness",
    description:
      "Claude Code と Codex CLI に、プロジェクト固有の知識と、機械で確認できる規則を与えるパッケージ群です。",
    href: "https://agent-harness-docs.emon-apps.workers.dev",
    technologies: [
      "TypeScript",
      "apm",
      "ESLint",
      "textlint",
      "Zensical",
      "Cloudflare Workers",
      "GitHub Actions",
    ],
  },
]);
