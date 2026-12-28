import type { APIRoute } from "astro";
import type { PlaygroundProject } from "@fukuemon/playground-project";
import { listPlaygroundProjectPaths } from "../../../features/playground-catalog/project-paths.adapter";

/** 記事に埋め込む実行環境のプロジェクトごとに、JSON を書き出す。 */
export const getStaticPaths = listPlaygroundProjectPaths;

/** 実行環境が開くプロジェクトの JSON を返す。 */
export const GET: APIRoute<{ project: PlaygroundProject }> = ({ props }) =>
  Response.json(props.project);
