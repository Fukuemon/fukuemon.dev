// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { EDITOR_AREA_TEST_ID, focusEditorArea } from "./focus-editor-area";

describe("focusEditorArea", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("領域のフォーカスが外れたら、tabindex と輪の指定が残らないこと", () => {
    document.body.innerHTML = `<div data-testid="${EDITOR_AREA_TEST_ID}"><section></section></div><button type="button">外</button>`;
    const area = document.querySelector("section");
    const attributes = () => [
      area?.getAttribute("tabindex"),
      area?.getAttribute("data-focus-ring"),
    ];
    focusEditorArea();
    expect(document.activeElement).toBe(area);
    expect(attributes()).toStrictEqual(["-1", "editor-area"]);
    document.querySelector("button")?.focus();
    expect(attributes()).toStrictEqual([null, null]);
  });
});
