import type { APIRoute } from "astro";
import { listArticleItems } from "../infrastructure/articles";
import { buildRss } from "../features/articles/rss.logic";

/** 記事の一覧の RSS を返す。`astro.config.ts` に `site` が無いときは例外を投げる。 */
export const GET: APIRoute = async ({ site }) => {
  if (site === undefined) throw new Error("astro.config.ts に site が無い");
  const items = await listArticleItems();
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
