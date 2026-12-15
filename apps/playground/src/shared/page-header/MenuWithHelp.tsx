import { ActionMenu, type ActionMenuItem } from "@fukuemon/ui";
import { useEffect, useRef, useState } from "react";

import { SaveHelpLines } from "./SaveHelpLines";

/** ヘルプの説明の面。HelpButton の compact の説明と同じ見た目にする。 */
const HELP_PANEL_CLASS =
  "absolute top-full right-0 z-20 mt-1 w-72 animate-fade-in rounded-control border border-border-field bg-surface-raised px-3 py-2 text-body-compact text-text shadow-raised focus-visible:focus-ring-inset";

/**
 * 狭い配置の「…」のメニュー。hasHelp のときは「保存の状態について」の項目を足し、選ぶと保存の状態のヘルプの説明（helpLines）を「…」の下に開く。
 * 説明は、外を押すか、フォーカスが「…」と説明の外へ出るか、「…」を押すと閉じる。Escape キーでは、閉じてフォーカスを「…」へ戻す。
 */
export function MenuWithHelp({
  items,
  hasHelp,
  helpLines,
}: {
  items: ActionMenuItem[];
  hasHelp: boolean;
  helpLines: readonly string[];
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!isHelpOpen || !root) return;
    const close = () => setHelpOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      const panel = root.querySelector("[data-testid=playground-code-help-text]");
      if (!panel?.contains(event.target as Node)) close();
    };
    // constraint: Escape は、フォーカスが「…」か説明の中にあるときだけ扱う。エディタの補完と検索を閉じる Esc を横取りしない
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      close();
      root.querySelector<HTMLElement>("[data-testid=playground-code-menu]")?.focus();
    };
    // constraint: キーボードで「…」を押してメニューを開くときも閉じる。開いたメニューが説明の下に隠れないようにする
    const onClick = (event: MouseEvent) => {
      const menuButton = root.querySelector("[data-testid=playground-code-menu]");
      if (menuButton?.contains(event.target as Node)) close();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("focusout", onFocusOut);
    root.addEventListener("click", onClick);
    return () => {
      root.removeEventListener("click", onClick);
      document.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [isHelpOpen]);

  const help: ActionMenuItem = {
    id: "help",
    label: "保存の状態について",
    onSelect: () => setHelpOpen(true),
    testId: "playground-code-menu-help",
  };
  return (
    <span className="relative inline-flex" ref={rootRef}>
      <ActionMenu
        density="compact"
        items={hasHelp ? [...items, help] : items}
        label="メニュー"
        testId="playground-code-menu"
      />
      {isHelpOpen && hasHelp && (
        <div
          className={HELP_PANEL_CLASS}
          data-testid="playground-code-help-text"
          // constraint: 説明の文字を押したときに、フォーカスを説明へ移す。移らないと、フォーカスが body へ移り、focusout で説明が閉じ、Escape キーも届かない
          tabIndex={-1}
        >
          <SaveHelpLines lines={helpLines} />
        </div>
      )}
    </span>
  );
}
