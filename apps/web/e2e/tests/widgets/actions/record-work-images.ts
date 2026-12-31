import type { Page } from "@playwright/test";

/** これから読み込む作品の画像のファイル名を集める。返す配列には、読み込みのたびに追記する */
export const recordWorkImages = (page: Page) => {
  const loaded: string[] = [];
  page.on("request", (request) => {
    const name = /\/_astro\/(work-[a-z-]+)\./.exec(request.url())?.[1];
    if (name) loaded.push(name);
  });
  return loaded;
};
