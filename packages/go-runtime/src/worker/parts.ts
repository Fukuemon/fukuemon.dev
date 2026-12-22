/**
 * 分けて配る WASM を全て取得し、順につないだ 1 つの Response にする。どれかを取得できないときは失敗する。
 * Response の content-type を application/wasm にして、取得しながらコンパイルできるようにする。
 */
export async function joinParts(
  urls: readonly URL[],
  fetchPart: (url: URL) => Promise<Response> = fetch,
): Promise<Response> {
  const responses = await Promise.all(urls.map((url) => fetchPart(url)));
  const bodies = responses.map((response, index) => {
    if (!response.ok || response.body === null) {
      throw new Error(`${urls[index]} を取得できませんでした（${response.status}）`);
    }
    return response.body;
  });
  const joined = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const body of bodies) {
        const reader = body.getReader();
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
          controller.enqueue(chunk.value);
        }
      }
      controller.close();
    },
  });
  return new Response(joined, { headers: { "content-type": "application/wasm" } });
}
