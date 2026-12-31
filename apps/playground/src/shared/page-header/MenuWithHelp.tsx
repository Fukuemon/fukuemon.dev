import { ActionMenu, type ActionMenuItem } from "@fukuemon/ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { SaveHelpLines } from "./SaveHelpLines";
import styles from "./MenuWithHelp.module.css";

/**
 * ヘッダの「…」のメニュー。hasHelp のときは「保存の状態について」の項目を足し、選ぶと保存の状態のヘルプの説明（helpLines）を「…」の下に開く。
 * trailingItems は「保存の状態について」の後に並べる。
 * 説明は、外を押すか、フォーカスが「…」と説明の外へ出るか、「…」を押すと閉じる。Escape キーでは、閉じてフォーカスを「…」へ戻す。
 */
export function MenuWithHelp({
  items,
  hasHelp,
  helpLines,
  trailingItems = [],
  maxBlockSize,
}: {
  items: ActionMenuItem[];
  hasHelp: boolean;
  helpLines: readonly string[];
  trailingItems?: ActionMenuItem[];
  /** 「…」の高さの上限。`ActionMenu` に渡す。 */
  maxBlockSize?: string | undefined;
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);

  // constraint: 説明を DOM から消す前に、フォーカスが説明の中にあるかを調べる。消した後は body へ移っていて区別できない
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (hasHelp || !isHelpOpen || !root) return;
    const panel = root.querySelector("[data-testid=playground-code-help-text]");
    if (panel?.contains(document.activeElement)) {
      root.querySelector<HTMLElement>("[data-testid=playground-code-menu]")?.focus();
    }
    setHelpOpen(false);
  }, [hasHelp, isHelpOpen]);

  useEffect(() => {
    const root = rootRef.current;
    if (!isHelpOpen || !root) return;
    const close = () => setHelpOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      const panel = root.querySelector("[data-testid=playground-code-help-text]");
      if (!(event.target instanceof Node && panel?.contains(event.target))) close();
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
      if (event.target instanceof Node && menuButton?.contains(event.target)) close();
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node && root.contains(next))) close();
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
    mark: { "data-element": "メニューの「保存の状態について」", "data-kind": "操作" },
    onSelect: () => setHelpOpen(true),
    testId: "playground-code-menu-help",
  };
  return (
    <span className={styles["root"]} data-notice-return="more" ref={rootRef}>
      <ActionMenu
        density="compact"
        items={[...items, ...(hasHelp ? [help] : []), ...trailingItems]}
        label="メニュー"
        maxBlockSize={maxBlockSize}
        mark={{ "data-element": "「…」メニューボタン", "data-kind": "操作" }}
        testId="playground-code-menu"
        triggerSize="large"
      />
      {isHelpOpen && (
        <div
          className={styles["help"]}
          data-element="保存の状態のヘルプの説明"
          data-focus-ring="inset"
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
