import type { APIRoute } from "astro";
import type { PlaygroundProject } from "@fukuemon/playground-project";
import { listPlaygroundProjectPaths } from "../../../features/playground-catalog/project-paths.adapter";

export const getStaticPaths = listPlaygroundProjectPaths;

export const GET: APIRoute<{ project: PlaygroundProject }> = ({ props }) =>
  Response.json(props.project);
