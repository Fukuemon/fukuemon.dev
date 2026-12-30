import type { Locator, Page } from "@playwright/test";

/**
 * url に合う通信の応答を ms 遅らせる。
 * 遅れそのものがテストの条件（HTML や場面のバンドルが遅く届く）なので、何かを待つ代わりの固定の待ちではない。
 */
export const delayResponse = (page: Page, url: string, ms: number) =>
  page.route(url, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });

type HeldMessage = { origin: string; type: string; ms: number | "manual" };

/** `ms: "manual"` で止めたメッセージを通す合図。枠の `window` に送る */
const RELEASE = "release-held-messages";

/** ブラウザで動く。`held` に合うメッセージを 1 度止め、時間を置くか、手動で通すまで待って送り直す */
function holdMessage(held: HeldMessage & { release: string }): void {
  if (location.origin !== held.origin) return;
  const released = new WeakSet<Event>();
  const gate = new Promise((resolve) => {
    window.addEventListener(held.release, resolve, { once: true });
  });
  window.addEventListener("message", (event: MessageEvent<{ type?: unknown }>) => {
    if (released.has(event) || event.data?.type !== held.type) return;
    event.stopImmediatePropagation();
    const { data, origin, source } = event;
    const later = new MessageEvent("message", { data, origin, source });
    released.add(later);
    const { ms } = held;
    const wait = ms === "manual" ? gate : new Promise((resolve) => setTimeout(resolve, ms));
    void wait.then(() => window.dispatchEvent(later));
  });
}

/**
 * 枠がメッセージを受けるのを遅らせる。記事を開く前に呼ぶ。
 * 遅れそのものがテストの条件（枠の応答が届く前に記事を操作する）なので、何かを待つ代わりの固定の待ちではない。
 */
export const delayFrameMessage = (page: Page, held: HeldMessage) =>
  page.addInitScript(holdMessage, { ...held, release: RELEASE });

/** `ms: "manual"` で止めたメッセージを通す。後から届くものは止めない。枠の中の要素を渡す。 */
export const releaseFrameMessages = (frameElement: Locator) =>
  frameElement.evaluate((_, release) => window.dispatchEvent(new Event(release)), RELEASE);
