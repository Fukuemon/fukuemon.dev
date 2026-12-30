// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SaveButton } from "../page-header/SaveButton";
import { type ManualSaveOutcome, SAVE_DONE_MS, useManualSave } from "./useManualSave";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness({ save }: { save: () => Promise<ManualSaveOutcome> }) {
  const { save: run, done } = useManualSave(save, []);
  return <SaveButton done={done} failed={false} onSave={run} pending={false} />;
}

const open = (save: () => Promise<ManualSaveOutcome>) => {
  render(
    <ToastProvider>
      <Harness save={save} />
      <ToastViewport testIds={{ toast: "toast" }} />
    </ToastProvider>,
  );
};

const click = () =>
  act(async () => {
    fireEvent.click(screen.getByTestId("playground-code-save"));
    await vi.advanceTimersByTimeAsync(0);
  });

const toasts = () => screen.queryAllByTestId("playground-code-save-toast");

describe("useManualSave", () => {
  it.each([
    [false, "保存しました"],
    [true, "保存しました。実行し直します"],
  ])("実行し直すかが %s のときは「%s」と知らせ、完了の印を 2 秒で消す", async (reruns, title) => {
    open(async () => ({ result: "saved", reruns }));
    await click();
    expect(toasts().map((toast) => toast.textContent)).toStrictEqual([
      expect.stringContaining(title),
    ]);
    expect(screen.queryByTestId("playground-code-save-done")).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DONE_MS));
    expect(screen.queryByTestId("playground-code-save-done")).toBeNull();
  });

  it("保存できないときは、渡された理由を知らせ、「保存しました」を出さない", async () => {
    open(async () => ({
      result: "unavailable",
      reruns: false,
      failure: { title: "保存できません", message: "このブラウザでは保存できません。" },
    }));
    await click();
    expect(screen.getByTestId("toast").textContent).toContain("このブラウザでは保存できません。");
    expect(toasts()).toStrictEqual([]);
  });

  it("保存の途中に重ねて押した分も save に渡し、知らせは 1 回だけ出す", async () => {
    let finish: (outcome: ManualSaveOutcome) => void = () => undefined;
    const pending = new Promise<ManualSaveOutcome>((resolve) => (finish = resolve));
    const save = vi.fn(() => pending);
    open(save);
    await click();
    await click();
    await act(async () => finish({ result: "saved", reruns: false }));
    expect([save.mock.calls.length, toasts().length]).toStrictEqual([2, 1]);
  });

  it("保存が投げたときは記録し、次の操作を受ける", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const save = vi.fn(async (): Promise<ManualSaveOutcome> => {
      throw new Error("x");
    });
    open(save);
    await click();
    await click();
    expect(save).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
