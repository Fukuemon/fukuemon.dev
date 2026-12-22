import { handleRequest, type Env } from "./worker/handler";

/** preview.fukuemon.dev の Worker。中継のページと Service Worker を配る。 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
