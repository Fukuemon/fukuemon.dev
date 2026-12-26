import { listPublicArticleBodies } from "../../infrastructure/articles";
import { planProjectPages } from "./project-pages.adapter";

/** プロジェクトの JSON のページの `getStaticPaths` が返す、ページを書き出す記事が埋め込むプロジェクト (docs/adr/playground-projects-as-json.md) */
export async function listPlaygroundProjectPaths() {
  return planProjectPages(await listPublicArticleBodies());
}
