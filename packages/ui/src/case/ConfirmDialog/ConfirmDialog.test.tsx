import { composeStories } from "@storybook/react-vite";
import { render, screen, waitFor } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import { ConfirmDialog } from "./ConfirmDialog";
import * as stories from "./ConfirmDialog.stories";

const { Closed, Confirming } = composeStories(stories);

const openDialog = async (onConfirm = fn()) => {
  render(<Closed onConfirm={onConfirm} />);
  const opener = screen.getByRole("button", { name: "server.js を削除" });
  await userEvent.click(opener);
  return {
    opener,
    onConfirm,
    dialog: screen.getByRole("dialog", { name: "server.js を削除する" }),
  };
};

describe("ConfirmDialog", () => {
  it("testIds を、ダイアログ、確定のボタン、やめるのボタンに付ける", () => {
    render(
      <ConfirmDialog
        confirmLabel="削除する"
        isOpen
        onCancel={fn()}
        onConfirm={fn()}
        testIds={{ dialog: "dialog", confirm: "confirm", cancel: "cancel" }}
        title="削除しますか"
      >
        戻せません。
      </ConfirmDialog>,
    );
    expect(screen.getByTestId("dialog")).toBe(screen.getByRole("dialog", { name: "削除しますか" }));
    expect(screen.getByTestId("confirm")).toBe(screen.getByRole("button", { name: "削除する" }));
    expect(screen.getByTestId("cancel")).toBe(screen.getByRole("button", { name: "やめる" }));
  });

  it("開くと、題と本文に失うものの名前を出し、やめるのボタンにフォーカスを当てる", async () => {
    const { dialog } = await openDialog();
    // 開いた直後は濃度が 0 から上がる途中なので、見えるまで待つ
    await waitFor(() => expect(dialog).toBeVisible());
    expect(dialog).toHaveTextContent("src/server.js を削除する。");
    expect(screen.getByRole("button", { name: "やめる" })).toHaveFocus();
  });

  it("やめるのボタンで閉じ、開いたボタンにフォーカスを戻し、確定の処理を呼ばない", async () => {
    const { opener, onConfirm } = await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Esc のキーで閉じ、開いたボタンにフォーカスを戻し、確定の処理を呼ばない", async () => {
    const { opener, onConfirm } = await openDialog();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("確定のボタンを押すと、確定の処理を 1 回だけ呼ぶ", async () => {
    const { onConfirm } = await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("確定の処理中は、確定のボタンを押しても確定の処理を呼ばず、Esc のキー、やめるのボタン、閉じるボタンで閉じない", async () => {
    const onConfirm = fn();
    render(<Confirming onConfirm={onConfirm} />);
    const confirm = screen.getByRole("button", { name: "削除する" });
    expect(confirm).toHaveAttribute("aria-busy", "true");
    await userEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    // Playwright は aria-disabled の要素を押せないものとして待つので、force で押す
    await userEvent.click(screen.getByRole("button", { name: "やめる" }), { force: true });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("確定とやめるのボタンは、44×44 px 以上で押せる", async () => {
    await openDialog();
    for (const name of ["やめる", "削除する"]) {
      const rect = screen.getByRole("button", { name }).getBoundingClientRect();
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  });

  it("marks を渡すとダイアログと各部品に目印を付け、渡さないと付けない", () => {
    const { container, rerender } = render(
      <ConfirmDialog
        confirmLabel="削除する"
        isOpen
        marks={{
          dialog: { "data-element": "ダイアログ本体" },
          title: { "data-element": "ダイアログ見出し" },
          body: { "data-element": "確認の説明" },
          cancel: { "data-element": "「やめる」ボタン", "data-kind": "操作" },
          confirm: { "data-element": "「削除する」ボタン", "data-kind": "操作" },
        }}
        onCancel={fn()}
        onConfirm={fn()}
        testIds={{
          dialog: "dialog",
          title: "title",
          body: "body",
          cancel: "cancel",
          confirm: "confirm",
        }}
        title="削除しますか"
      >
        戻せません。
      </ConfirmDialog>,
    );
    expect(screen.getByTestId("dialog")).toHaveAttribute("data-element", "ダイアログ本体");
    expect(screen.getByTestId("title")).toHaveAttribute("data-element", "ダイアログ見出し");
    expect(screen.getByTestId("body")).toHaveAttribute("data-element", "確認の説明");
    expect(screen.getByTestId("cancel")).toHaveAttribute("data-element", "「やめる」ボタン");
    expect(screen.getByTestId("cancel")).toHaveAttribute("data-kind", "操作");
    expect(screen.getByTestId("confirm")).toHaveAttribute("data-element", "「削除する」ボタン");
    expect(screen.getByTestId("confirm")).toHaveAttribute("data-kind", "操作");

    rerender(
      <ConfirmDialog
        confirmLabel="削除する"
        isOpen
        onCancel={fn()}
        onConfirm={fn()}
        title="削除しますか"
      >
        戻せません。
      </ConfirmDialog>,
    );
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
