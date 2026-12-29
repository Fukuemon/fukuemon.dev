import { completionStatus, startCompletion } from "@codemirror/autocomplete";
import { javascript } from "@codemirror/lang-javascript";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { codeEditorExtensions } from "./extensions";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

const open = (doc = "") => {
  const frame = document.createElement("div");
  frame.style.height = "200px";
  const next = document.createElement("button");
  next.textContent = "次の要素";
  document.body.append(frame, next);
  const view = new EditorView({
    doc,
    parent: frame,
    extensions: [codeEditorExtensions({ label: "コード" }), javascript()],
  });
  views.push(view);
  view.focus();
  const list = () => view.dom.querySelector(".cm-tooltip-autocomplete");
  // constraint: 配置の前と画面の外の一覧は top が -10000px になる
  const listTop = () => list()?.getBoundingClientRect().top ?? Number.NaN;
  return { view, next, list, listTop };
};

describe("エディタの Esc と Tab", () => {
  it("候補が見えているときの Esc は閉じるだけで、もう一度の Esc と Tab で外へ移る", async () => {
    const { view, next, list, listTop } = open();
    await userEvent.keyboard("con");
    await expect.poll(listTop).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    expect([completionStatus(view.state), list()]).toStrictEqual([null, null]);
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(view.contentDOM);
    await userEvent.keyboard("{Escape}{Tab}");
    expect(document.activeElement).toBe(next);
  });

  it("一覧を出した後に入力の行を画面の外へスクロールすると、Esc 1 回と Tab で外へ移る", async () => {
    const { view, next, list, listTop } = open("\n".repeat(50));
    await userEvent.keyboard("con");
    await expect.poll(listTop).toBeGreaterThan(0);
    view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight;
    await expect.poll(listTop).toBeLessThan(0);
    expect(list()).not.toBeNull();
    await userEvent.keyboard("{Escape}{Tab}");
    expect(document.activeElement).toBe(next);
  });

  it("一覧を出したまま次の候補を準備している間の Esc は、閉じるだけにする", async () => {
    const { view, list, listTop } = open();
    await userEvent.keyboard("con");
    await expect.poll(listTop).toBeGreaterThan(0);
    startCompletion(view);
    expect([completionStatus(view.state), list() !== null]).toStrictEqual(["pending", true]);
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }),
    );
    expect([completionStatus(view.state), list()]).toStrictEqual([null, null]);
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(view.contentDOM);
  });
});
