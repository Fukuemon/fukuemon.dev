import { getCollection, getEntry, render } from "astro:content";
import { assertContentGraph } from "../domain/article-graph";
import { listArticles, planSeriesPages, type SeriesSource } from "../domain/article-list";
import { type ArticleSeries, isPublic, planArticlePages } from "../domain/article-pages";

/** 記事のページが描く値。Astro のエントリの形をページに出さない (packages/content-model/adr/astro-independence.md) */
export type ArticlePageProps = {
  id: string;
  title: string;
  description: string;
  publishedAt: Date;
  updatedAt?: Date | undefined;
  series?: ArticleSeries | undefined;
};

async function loadArticlesAndSeries() {
  const [articles, series] = await Promise.all([
    getCollection("articles"),
    getCollection("series"),
  ]);
  assertContentGraph(articles);
  // series の glob は `<series>/index.md` を読み、id はディレクトリ名から始まる
  const seriesSources: SeriesSource[] = series.map((s) => ({
    name: s.id.replace(/\/.*/s, ""),
    data: s.data,
  }));
  return { articles, series: seriesSources };
}

/** 記事のページの `getStaticPaths` が返す、書き出す記事のパスと props */
export async function listArticlePaths() {
  const { articles, series } = await loadArticlesAndSeries();
  const titles = new Map(series.map((s) => [s.name, s.data.title]));
  return planArticlePages(articles, titles, import.meta.env.DEV).map(({ article, series }) => {
    const { title, description, publishedAt, updatedAt } = article.data;
    return {
      params: { slug: article.id },
      props: {
        id: article.id,
        title,
        description,
        publishedAt,
        updatedAt,
        series,
      } satisfies ArticlePageProps,
    };
  });
}

/** 記事の本文を描くコンポーネントと、原稿の本文を返す */
export async function renderArticle(id: string) {
  const entry = await getEntry("articles", id);
  if (!entry) throw new Error(`記事が見つからない: ${id}`);
  const { Content } = await render(entry);
  return { Content, body: entry.body ?? "" };
}

/** 記事の一覧と RSS に載せる記事を、新しい順に返す */
export async function listArticleItems() {
  const { articles, series } = await loadArticlesAndSeries();
  return listArticles(articles, series, import.meta.env.DEV);
}

/** シリーズのページの `getStaticPaths` が返す、書き出すシリーズのパスと props */
export async function listSeriesPaths() {
  const { articles, series } = await loadArticlesAndSeries();
  return planSeriesPages(articles, series, import.meta.env.DEV).map((page) => ({
    params: { series: page.name },
    props: page,
  }));
}

/** ページを書き出す記事の id、原稿のパス、contentId、本文を返す */
export async function listPublicArticleBodies() {
  const { articles } = await loadArticlesAndSeries();
  const dev = import.meta.env.DEV;
  return articles
    .filter((a) => isPublic(a.data, dev))
    .map((a) => ({ id: a.id, filePath: a.filePath, contentId: a.data.contentId, body: a.body }));
}
