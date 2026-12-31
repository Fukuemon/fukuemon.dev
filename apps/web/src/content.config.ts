import { defineCollection } from "astro:content";
import { articleSchema, seriesSchema } from "@fukuemon/content-model";
import { articlesLoader, seriesLoader } from "./infrastructure/articles-loader";

/** データソースを差し替える点。schema は Content Model が持つ。 */
export const collections = {
  articles: defineCollection({ loader: articlesLoader(), schema: articleSchema }),
  series: defineCollection({
    loader: seriesLoader(),
    schema: seriesSchema,
  }),
};
