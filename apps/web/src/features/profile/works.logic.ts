import { z } from "astro/zod";
import agentHarnessDiagram from "./work-agent-harness.svg?raw";
import depwalkDark from "./work-depwalk-dark.webp?url";
import depwalkFullDark from "./work-depwalk-full-dark.webp?url";
import depwalkFullLight from "./work-depwalk-full-light.webp?url";
import depwalkLight from "./work-depwalk-light.webp?url";
import editorDark from "./work-editor-dark.webp?url";
import editorLight from "./work-editor-light.webp?url";
import gardenNight from "./work-fukuemon-dev-night.webp?url";
import gardenDay from "./work-fukuemon-dev.webp?url";
import nurseCalendar from "./work-visiting-nurse-calendar.webp?url";
import nurseCheck from "./work-visiting-nurse-check.webp?url";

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

const rasterShape = {
  src: z
    .string()
    .trim()
    .refine(isSafeLink, "画像のパスはサイト内の相対パスか https:// の URL にする"),
  alt: z.string().trim().min(1, "画像の代替テキストが空である"),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
};

const rasterSchema = z.object(rasterShape).readonly();

const tonePairSchema = z.object({ light: rasterSchema, dark: rasterSchema }).readonly();

const captionSchema = z.string().trim().min(1, "画像の下の説明が空である").optional();

/** 作品に載せる 1 枚分の画像の schema。single は 1 枚、tone は明暗の組、diagram はページに埋め込む SVG である */
const workImageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("single"), ...rasterShape, caption: captionSchema }).readonly(),
  z
    .object({
      kind: z.literal("tone"),
      light: rasterSchema,
      dark: rasterSchema,
      caption: captionSchema,
      /** 大きく見る面に出す全体の画像。持つ画像だけに「大きく見る」のボタンを付ける */
      zoom: tonePairSchema.optional(),
    })
    .readonly(),
  z
    .object({
      kind: z.literal("diagram"),
      svg: z.string().startsWith("<svg", "図は SVG の文字列にする"),
      alt: z.string().trim().min(1, "画像の代替テキストが空である"),
      caption: captionSchema,
    })
    .readonly(),
]);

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
    images: z
      .array(workImageSchema)
      .min(1, "画像の一覧が空である")
      .refine(
        (images) =>
          images.filter((image) => image.kind === "tone" && image.zoom !== undefined).length <= 1,
        "大きく見る画像は 1 件の作品に 1 枚までにする",
      )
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

/** 作品に載せる 1 枚分の画像 */
export type WorkImage = z.infer<typeof workImageSchema>;

/** 画像のファイル 1 つ。代わりの文と、ファイルの寸法を持つ */
type WorkRaster = z.infer<typeof rasterSchema>;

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

/** 大きく見る面 1 つ分。作品の ID と題と、面に出す明暗の組 */
export type WorkZoom = Readonly<{
  id: string;
  title: string;
  zoom: Readonly<{ light: Readonly<WorkRaster>; dark: Readonly<WorkRaster> }>;
}>;

/**
 * 大きく見る面を持つ画像を、作品一覧の順に取り出す。面の ID は作品の ID から作るので、1 件の作品で面を持てる画像は 1 枚である。
 *
 * @param items - 作品一覧
 * @returns 面の一覧
 * @example
 * zoomsOf([]) // => []
 */
export function zoomsOf(items: Works): readonly WorkZoom[] {
  return items.flatMap(({ id, title, images }) => {
    const zoom = images?.flatMap((image) => (image.kind === "tone" ? (image.zoom ?? []) : []))[0];
    return zoom === undefined ? [] : [{ id, title, zoom }];
  });
}

/** 本番のトップに載せる作品一覧。並びの順に表示し、空のときは整備中の文を表示する */
export const works: Works = parseWorks([
  {
    id: "fukuemon-dev",
    title: "fukuemon.dev",
    description:
      "技術記事と、ブラウザで Node.js と SQL を動かせるプレイグラウンドを公開している個人サイトです。",
    images: [
      {
        kind: "tone",
        light: {
          src: gardenDay,
          alt: "fukuemon.dev のトップの、秋の昼の庭",
          width: 1280,
          height: 672,
        },
        dark: {
          src: gardenNight,
          alt: "fukuemon.dev のトップの、秋の夜の庭",
          width: 1280,
          height: 672,
        },
        caption: "サイトのトップの庭",
      },
      {
        kind: "tone",
        light: {
          src: editorLight,
          alt: "プレイグラウンドの画面。左にファイルの一覧、中央に server.js のコード、右に実行結果のセッションの一覧、下に実行のログ",
          width: 1280,
          height: 800,
        },
        dark: {
          src: editorDark,
          alt: "プレイグラウンドの画面。左にファイルの一覧、中央に server.js のコード、右に実行結果のセッションの一覧、下に実行のログ",
          width: 1280,
          height: 800,
        },
        caption: "プレイグラウンドで教材を動かした画面",
      },
    ],
    href: "https://github.com/Fukuemon/fukuemon.dev",
    technologies: ["Astro", "React", "TypeScript", "Three.js", "Go", "Cloudflare Workers"],
  },
  {
    id: "depwalk",
    title: "depwalk",
    description:
      "Java と Spring Boot のメソッドの呼び出し元と呼び出し先を調べ、変更の影響が及ぶ範囲を確かめる CLI ツールです。",
    images: [
      {
        kind: "tone",
        light: {
          src: depwalkLight,
          alt: "depwalk の実行結果。JpaOrderRepository の save の呼び出し元を OrderController の placeOrder まで、placeOrder の呼び出し先を save まで、木の形で表示している",
          width: 990,
          height: 676,
        },
        dark: {
          src: depwalkDark,
          alt: "depwalk の実行結果。JpaOrderRepository の save の呼び出し元を OrderController の placeOrder まで、placeOrder の呼び出し先を save まで、木の形で表示している",
          width: 990,
          height: 676,
        },
        caption: "付属のサンプルを解析した結果",
        zoom: {
          light: {
            src: depwalkFullLight,
            alt: "depwalk の実行結果。JpaOrderRepository の save の呼び出し元を OrderController の placeOrder まで、placeOrder の呼び出し先を save まで、木の形で表示している",
            width: 2686,
            height: 676,
          },
          dark: {
            src: depwalkFullDark,
            alt: "depwalk の実行結果。JpaOrderRepository の save の呼び出し元を OrderController の placeOrder まで、placeOrder の呼び出し先を save まで、木の形で表示している",
            width: 2686,
            height: 676,
          },
        },
      },
    ],
    href: "https://github.com/Fukuemon/depwalk",
    technologies: ["Go", "Java"],
  },
  {
    id: "visiting-nurse-improvement",
    title: "訪問看護施設の業務改善",
    description:
      "専門学校の 2 年次から、訪問看護ステーションの業務を効率化するプロジェクトに取り組んでいます。",
    images: [
      {
        kind: "single",
        src: nurseCalendar,
        alt: "予定のカレンダーのデザイン案。左に職員の一覧、右に 1 か月の訪問と会議の予定",
        width: 1280,
        height: 800,
      },
      {
        kind: "single",
        src: nurseCheck,
        alt: "予定と実績の照合の結果のデザイン案。上に不整合、予定のみ、実績のみ、整合の件数、下に違いのある訪問の表",
        width: 1280,
        height: 800,
      },
    ],
    href: "https://youtu.be/2rlU68ikCJs",
  },
  {
    id: "agent-harness",
    title: "agent-harness",
    description:
      "Claude Code と Codex CLI に、プロジェクト固有の知識と、機械で確認できる規則を与えるパッケージ群です。",
    images: [
      {
        kind: "diagram",
        svg: agentHarnessDiagram,
        alt: "agent-harness の全体像。スキル、テンプレート、チェックを利用者のリポジトリに配る。リポジトリでは、AI エージェントが固有の知識を読んで変更し、自動チェックと警告フックが失敗と警告を差し戻す。人は設計し、判断し、承認する",
      },
    ],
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
