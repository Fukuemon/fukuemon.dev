import type { APIRoute } from "astro";
import { getArticleList } from "../data/articles";
import { buildRss } from "../features/articles/rss.logic";

export const GET: APIRoute = async ({ site }) => {
  if (site === undefined) throw new Error("astro.config.ts に site が無い");
  const items = await getArticleList();
  const xml = buildRss(
    {
      title: "fukuemon.dev",
      description: "fukuemon.dev",
      language: "ja",
      site,
    },
    items.map((i) => i.ref),
  );
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
