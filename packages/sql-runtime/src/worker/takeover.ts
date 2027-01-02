/** DB を渡すときに、実行中の SQL の終わりを待つ上限（ms）。 */
export const HANDOVER_WAIT_MS = 3000;

/** DB を渡すように頼んでから、諦めるまでの時間（ms）。合図の期限もこの長さにする。 */
export const TAKEOVER_TIMEOUT_MS = 5000;

/** 合図の送り口。BroadcastChannel の使う操作だけを持つ。テストでは、同じ形の偽物を渡す。 */
export type ChannelLike = {
  postMessage: (message: ReleaseRequest) => void;
  addEventListener: (type: "message", listener: (event: Event) => void) => void;
};

/** ロックを持つタブに、DB を閉じて渡すように頼む合図。deadline は Date.now() の値で、残りが HANDOVER_WAIT_MS より短い合図は、過ぎた合図と同じに捨てる。 */
export type ReleaseRequest = { type: "release"; deadline: number };

/** 届いた値が ReleaseRequest かを調べる。 */
export const isReleaseRequest = (data: unknown): data is ReleaseRequest =>
  typeof data === "object" &&
  data !== null &&
  "type" in data &&
  data.type === "release" &&
  "deadline" in data &&
  typeof data.deadline === "number";

/** name の BroadcastChannel。使えないときは undefined を返す。 */
export const defaultChannel = (name: string): ChannelLike | undefined =>
  typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(name);
