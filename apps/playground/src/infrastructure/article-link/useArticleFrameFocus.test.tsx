// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { articleLink } from "./article-connection";
import { useArticleFrameFocus } from "./useArticleFrameFocus";

const connection = {
  controlsPanes: false,
  count: 1,
  actionsInFrame: false,
  actionsInBar: false,
  actionsRequest: 0,
  closeInFrame: false,
};

beforeEach(() => {
  articleLink.connection.set(connection);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  Object.defineProperty(HTMLElement.prototype, "checkVisibility", {
    configurable: true,
    value: () => true,
  });
});

afterEach(() => {
  cleanup();
  articleLink.connection.set(undefined);
  Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
  vi.restoreAllMocks();
});

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function Frame({ projectId, focusPane }: { projectId?: string; focusPane: () => void }) {
  useArticleFrameFocus(projectId, focusPane, { layout: "", narrow: true, onEditor: false });
  return (
    <>
      <div data-testid="playground-code-editor">
        <textarea className="cm-content" />
      </div>
      <button data-element="「実行」ボタン" type="button">
        実行
      </button>
    </>
  );
}

describe("useArticleFrameFocus", () => {
  it.each([
    ["ある", "p", true],
    ["無い", undefined, false],
  ])(
    "教材の ID が%sとき、記事がペインを切り替え始めた後の入力欄のフォーカスを扱う",
    async (_, projectId, restored) => {
      render(<Frame focusPane={() => {}} {...(projectId && { projectId })} />);
      const input = screen.getByRole("textbox");
      input.focus();

      articleLink.connection.set({ ...connection, controlsPanes: true });
      input.blur();
      await nextFrame();

      expect(document.activeElement === input).toBe(restored);
    },
  );

  it("「実行」にフォーカスがあるまま記事のバーへ移ると、ペインへ移す", () => {
    const focusPane = vi.fn();
    render(<Frame projectId="p" focusPane={focusPane} />);
    screen.getByRole("button").focus();

    articleLink.connection.set({ ...connection, actionsInBar: true });

    expect(focusPane).toHaveBeenCalledTimes(1);
  });
});
