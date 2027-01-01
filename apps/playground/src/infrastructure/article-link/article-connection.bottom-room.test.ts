// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { createArticleLink, watchBottomRoom } from "./article-connection";

const connect = { type: "connect", version: 1, controlsPanes: true } as const;
const room = { type: "set-bottom-room", version: 1, height: 70 } as const;

const watch = () => {
  const link = createArticleLink(() => undefined);
  const target = document.implementation.createHTMLDocument();
  watchBottomRoom(target, link.connection);
  const placed = () => ({
    room: target.documentElement.style.getPropertyValue("--app-pane-tabs-bar-room"),
    rows: [...target.querySelectorAll<HTMLElement>("[data-toast-avoid]")].map(
      (row) => row.style.height,
    ),
  });
  return { link, placed };
};

describe("watchBottomRoom", () => {
  it("接続し直すと余白を消し、高さを受け直すと付け直す", () => {
    const { link, placed } = watch();
    link.receive(connect);
    link.receive(room);
    expect(placed()).toStrictEqual({ room: "70px", rows: ["70px"] });
    link.receive(connect);
    expect(placed()).toStrictEqual({ room: "", rows: [] });
    link.receive(room);
    expect(placed()).toStrictEqual({ room: "70px", rows: ["70px"] });
  });

  it("controlsPanes が false になると余白を消し、その後に高さを受けても付けない", () => {
    const { link, placed } = watch();
    link.receive(connect);
    link.receive(room);
    link.receive({ ...connect, controlsPanes: false });
    expect(placed()).toStrictEqual({ room: "", rows: [] });
    link.receive(room);
    expect(placed()).toStrictEqual({ room: "", rows: [] });
  });
});
