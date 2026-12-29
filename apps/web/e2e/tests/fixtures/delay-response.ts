import type { Page } from "@playwright/test";

/**
 * url に合う通信の応答を ms 遅らせる。
 * 遅れそのものがテストの条件（HTML や場面のバンドルが遅く届く）なので、何かを待つ代わりの固定の待ちではない。
 */
export const delayResponse = (page: Page, url: string, ms: number) =>
  page.route(url, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });

type HeldMessage = { origin: string; type: string; ms: number };

/** ブラウザで動く。`held` に合うメッセージを 1 度止め、時間を置いて送り直す */
function holdMessage(held: HeldMessage): void {
  if (location.origin !== held.origin) return;
  const released = new WeakSet<Event>();
  window.addEventListener("message", (event: MessageEvent<{ type?: unknown }>) => {
    if (released.has(event) || event.data?.type !== held.type) return;
    event.stopImmediatePropagation();
    const { data, origin, source } = event;
    const later = new MessageEvent("message", { data, origin, source });
    released.add(later);
    setTimeout(() => window.dispatchEvent(later), held.ms);
  });
}

/**
 * 枠がメッセージを受けるのを遅らせる。記事を開く前に呼ぶ。
 * 遅れそのものがテストの条件（枠の応答が届く前に記事を操作する）なので、何かを待つ代わりの固定の待ちではない。
 */
export const delayFrameMessage = (page: Page, held: HeldMessage) =>
  page.addInitScript(holdMessage, held);
