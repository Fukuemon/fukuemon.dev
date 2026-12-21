import type { APIRoute } from "astro";
import { ogImageResponse } from "../../features/og-image/render.adapter";

export const GET: APIRoute = () => ogImageResponse();
