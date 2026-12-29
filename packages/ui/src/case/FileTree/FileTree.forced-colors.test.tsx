import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { canvas, style, useForcedColors } from "../../test/forced-colors";
import { present } from "../../test/present";
import { FileTree } from "./FileTree";

const items = [
  { id: "src", label: "src", children: [{ id: "src/app.js", label: "app.js" }] },
  { id: "index.js", label: "index.js" },
];
const states = new Map([["src/app.js", { unsaved: true, change: "add" }]] as const);

describe("FileTree の forced-colors: active", () => {
  useForcedColors();

  it("開いた項目の塗り、選んだ項目の枠、階層の線、未保存の点を見分けられる", async () => {
    render(
      <FileTree
        currentId="index.js"
        fileStates={states}
        items={items}
        onSelect={() => undefined}
        selectedId="src"
      />,
    );
    await userEvent.click(screen.getByRole("treeitem", { name: "src" }));
    const directory = screen.getByRole("treeitem", { name: "src" });
    const current = screen.getByRole("treeitem", { name: "index.js" });
    const child = screen.getByRole("treeitem", { name: /app\.js/ });
    const guide = present(child.querySelector('[class*="guide"]'));
    const dot = present(child.querySelector('[class*="unsaved"]'));

    expect({
      fillDiffers: style(current).backgroundColor !== style(directory).backgroundColor,
      selectedEdgeShown: style(directory).borderLeftColor !== canvas(),
      guideShown: style(guide).borderInlineStartColor !== canvas(),
      dotShown: style(dot).borderTopColor !== canvas(),
    }).toStrictEqual({
      fillDiffers: true,
      selectedEdgeShown: true,
      guideShown: true,
      dotShown: true,
    });
  });

  it("追加と変更の印を地の色と違う色で出す", () => {
    render(
      <FileTree
        fileStates={
          new Map([
            ["added.js", { unsaved: false, change: "add" }],
            ["edited.js", { unsaved: false, change: "change" }],
          ] as const)
        }
        items={[
          { id: "added.js", label: "added.js" },
          { id: "edited.js", label: "edited.js" },
        ]}
        onSelect={() => undefined}
      />,
    );
    const markOf = (file: string, className: string) => {
      const mark = present(
        screen.getByRole("treeitem", { name: new RegExp(file) }).querySelector(className),
      );
      return { text: mark.textContent, shown: style(mark).color !== canvas() };
    };

    expect({
      added: markOf("added.js", '[class*="_add_"]'),
      edited: markOf("edited.js", '[class*="_change_"]'),
    }).toStrictEqual({
      added: { text: "+", shown: true },
      edited: { text: "~", shown: true },
    });
  });
});
