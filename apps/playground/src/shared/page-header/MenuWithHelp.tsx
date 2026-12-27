import { ActionMenu, type ActionMenuItem } from "@fukuemon/ui";
import { useEffect, useRef, useState } from "react";

import { SaveHelpLines } from "./SaveHelpLines";
import styles from "./MenuWithHelp.module.css";

/**
 * 狭い配置の「…」のメニュー。hasHelp のときは「保存の状態について」の項目を足し、選ぶと保存の状態のヘルプの説明（helpLines）を「…」の下に開く。
 * saveStatusText を渡すと、ヘッダから移した保存の状態を「保存の状態について」の直前に押せない項目として置く。
 * trailingItems は「保存の状態について」の後に並べる。
 * 説明は、外を押すか、フォーカスが「…」と説明の外へ出るか、「…」を押すと閉じる。Escape キーでは、閉じてフォーカスを「…」へ戻す。
 */
export function MenuWithHelp({
  items,
  hasHelp,
  helpLines,
  saveStatusText,
  trailingItems = [],
}: {
  items: ActionMenuItem[];
  hasHelp: boolean;
  helpLines: readonly string[];
  /** ヘッダに収まらないためメニューへ移した保存の状態の文。無いときは出さない。 */
  saveStatusText?: string | undefined;
  trailingItems?: ActionMenuItem[];
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);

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

  const saveStatusItem: ActionMenuItem | undefined =
    saveStatusText === undefined
      ? undefined
      : {
          id: "save-status",
          label: `保存の状態: ${saveStatusText}`,
          onSelect: () => undefined,
          isDisabled: true,
          testId: "playground-code-menu-save-status",
        };
  const help: ActionMenuItem = {
    id: "help",
    label: "保存の状態について",
    mark: { "data-element": "メニューの「保存の状態について」", "data-kind": "操作" },
    onSelect: () => setHelpOpen(true),
    testId: "playground-code-menu-help",
  };
  return (
    <span className={styles["root"]} ref={rootRef}>
      <ActionMenu
        density="compact"
        items={[
          ...items,
          ...(saveStatusItem === undefined ? [] : [saveStatusItem]),
          ...(hasHelp ? [help] : []),
          ...trailingItems,
        ]}
        label="メニュー"
        mark={{ "data-element": "「…」メニューボタン", "data-kind": "操作" }}
        testId="playground-code-menu"
      />
      {isHelpOpen && hasHelp && (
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
