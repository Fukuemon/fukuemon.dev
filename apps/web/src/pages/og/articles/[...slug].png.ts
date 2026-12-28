import type { APIRoute, GetStaticPaths } from "astro";
import { ogImageResponse } from "../../../features/og-image/render.adapter";
import { listArticlePaths, type ArticlePageProps } from "../../../infrastructure/articles";

/** 記事のページと同じ組で、OG の画像を書き出す。 */
export const getStaticPaths = (() => listArticlePaths()) satisfies GetStaticPaths;

/** 記事の題を描いた OG の画像を返す。 */
export const GET: APIRoute<ArticlePageProps> = ({ props }) => ogImageResponse(props.title);
