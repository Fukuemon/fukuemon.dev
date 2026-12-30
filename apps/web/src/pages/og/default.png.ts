import type { APIRoute } from "astro";
import { ogImageResponse } from "../../features/og-image/render.adapter";

/** 題を持たないページの OG の画像を返す。 */
export const GET: APIRoute = () => ogImageResponse();
