import { handleRequest } from "./handler";
import type { Env } from "./r2";

/** runtime-images.fukuemon.dev の Worker。R2 のイメージを返す。 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
