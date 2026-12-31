import { expect, it } from "vitest";
import { createFakeBucket } from "../test/fake-r2";
import worker from "./index";

it("fetch は handleRequest の応答を返す", async () => {
  const env = { IMAGES: createFakeBucket(), ALLOWED_ORIGIN: "https://play.fukuemon.dev" };
  const response = await worker.fetch(new Request("https://runtime-images.fukuemon.dev/"), env);
  expect(response.status).toBe(404);
});
