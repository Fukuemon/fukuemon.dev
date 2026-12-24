import type { APIRoute, GetStaticPaths } from "astro";
import { ogImageResponse } from "../../../features/og-image/render.adapter";
import { listArticlePaths, type ArticlePageProps } from "../../../infrastructure/articles";

export const getStaticPaths = (() => listArticlePaths()) satisfies GetStaticPaths;

export const GET: APIRoute<ArticlePageProps> = ({ props }) => ogImageResponse(props.title);
