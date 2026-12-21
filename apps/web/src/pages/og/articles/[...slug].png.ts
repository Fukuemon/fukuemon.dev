import type { APIRoute, GetStaticPaths } from "astro";
import { ogImageResponse } from "../../../features/og-image/render.adapter";
import { getArticlePaths, type ArticlePageProps } from "../../../data/articles";

export const getStaticPaths = (() => getArticlePaths()) satisfies GetStaticPaths;

export const GET: APIRoute<ArticlePageProps> = ({ props }) => ogImageResponse(props.title);
