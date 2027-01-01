import { describe, expect, it } from "vitest";
import { releasesRoom, roomHeight, roomToSend } from "./bottom-room.logic";

const MEASURE = { offset: 12, bottom: 832, tops: [774, 718] };

describe("下のバーが枠を覆う高さ", () => {
  it("画面の下端から、いちばん上の行の上端までの高さにする", () => {
    expect(roomHeight(MEASURE)).toBe(126);
  });

  it("行を 1 つも表示していなければ 0 にする", () => {
    expect(roomHeight({ ...MEASURE, tops: [] })).toBe(0);
  });

  it("低い横向きは 0 を送る", () => {
    expect(roomToSend(MEASURE, true)).toBe(0);
    expect(roomToSend(MEASURE, false)).toBe(126);
  });
});

describe("記事の余白", () => {
  it("高さを受け取ったと知らせない枠では残す", () => {
    expect(releasesRoom(undefined, "node-server")).toBe(false);
  });

  it("切り替える前の教材の知らせでは残す", () => {
    expect(releasesRoom("node-server", "oauth-code-flow")).toBe(false);
  });

  it("開いている教材の枠が知らせたら外す", () => {
    expect(releasesRoom("node-server", "node-server")).toBe(true);
  });
});
