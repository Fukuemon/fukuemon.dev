import { z } from "zod";

/** 記事の安定した識別子 `contentId` の書式。英小文字・数字で始まり、英小文字・数字・ハイフンのみを許す。 */
export const CONTENT_ID = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 実装した形式の値だけを並べる。
 * 先に受け付けると、ビルドを通った記事が表示のときに崩れる (docs/adr/single-content-type.md)
 */
export const ARTICLE_FORMATS = ["page"] as const;

/** 記事の Markdown ファイルの frontmatter を検証する schema。 */
export const articleSchema = z.object({
  contentId: z.string().regex(CONTENT_ID),
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()).min(1),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  publishedAt: z.coerce.date(),
  updatedAt: z.coerce.date().optional(),
  related: z.array(z.string()).default([]),
  repository: z.object({ url: z.string().url(), path: z.string().optional() }).optional(),
  format: z.enum(ARTICLE_FORMATS).default("page"),
  /** シリーズの中の読む順。小さいほど前。シリーズに入れない記事は書かない。 */
  order: z.number().int().optional(),
});

/** `articles/<series>/index.md` の frontmatter */
export const seriesSchema = z.object({
  title: z.string(),
  description: z.string(),
});

/** `articleSchema` が検証した記事の frontmatter。 */
export type ArticleData = z.infer<typeof articleSchema>;
/** 記事の形式（`ARTICLE_FORMATS` の要素）。 */
export type ArticleFormat = ArticleData["format"];
/** `seriesSchema` が検証したシリーズの `index.md` の frontmatter。 */
export type SeriesData = z.infer<typeof seriesSchema>;
