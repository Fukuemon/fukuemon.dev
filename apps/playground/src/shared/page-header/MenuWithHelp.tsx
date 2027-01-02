import { ActionMenu, type ActionMenuItem, Popover } from "@fukuemon/ui";
import { useLayoutEffect, useRef, useState } from "react";

import { SaveHelpLines } from "./SaveHelpLines";
import styles from "./MenuWithHelp.module.css";

const findMenuButton = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("[data-testid=playground-code-menu]");

/**
 * ヘッダの「…」のメニュー。hasHelp のときは「保存の状態について」の項目を足し、選ぶと保存の状態のヘルプの説明（helpLines）を「…」の下に開く。
 * trailingItems は「保存の状態について」の後に並べる。
 * 説明が高さに入り切らず中を縦に送る間だけ、Tab キーで説明へ移れる。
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
  const panelRef = useRef<HTMLDivElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);
  const [scrollable, setScrollable] = useState(false);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isHelpOpen || !panel) return undefined;
    const fit = () => setScrollable(panel.scrollHeight > panel.clientHeight);
    fit();
    // constraint: jsdom は ResizeObserver を持たない
    if (typeof ResizeObserver === "undefined") return undefined;
    // constraint: 記事のバーの高さが届くと、resize を起こさずに面の上限が変わるので、面の大きさを見る
    const observer = new ResizeObserver(fit);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [isHelpOpen, helpLines]);

  // constraint: 説明を DOM から消す前に、フォーカスが説明の中にあるかを調べる。消した後は body へ移っていて区別できない
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (hasHelp || !isHelpOpen || !root) return;
    if (panelRef.current?.contains(document.activeElement)) findMenuButton(root)?.focus();
    setHelpOpen(false);
  }, [hasHelp, isHelpOpen]);

  const help: ActionMenuItem = {
    id: "help",
    label: "保存の状態について",
    mark: { "data-element": "メニューの「保存の状態について」", "data-kind": "操作" },
    onSelect: () => setHelpOpen(true),
    testId: "playground-code-menu-help",
  };
  return (
    <Popover
      as="span"
      isOpen={isHelpOpen}
      onOpenChange={setHelpOpen}
      panelProps={{
        className: styles["help"],
        "data-element": "保存の状態のヘルプの説明",
        "data-focus-ring": "inset",
        "data-testid": "playground-code-help-text",
        // constraint: 中を送れるときは、キーボードで矢印キーを使って送れるように、Tab の順に入れる
        tabIndex: scrollable ? 0 : -1,
      }}
      panelRef={panelRef}
      rootProps={{ className: styles["root"], "data-notice-return": "more" }}
      rootRef={rootRef}
      externalTrigger={{
        find: findMenuButton,
        node: (
          <ActionMenu
            density="compact"
            items={[...items, ...(hasHelp ? [help] : []), ...trailingItems]}
            label="メニュー"
            maxBlockSize={maxBlockSize}
            mark={{ "data-element": "「…」メニューボタン", "data-kind": "操作" }}
            testId="playground-code-menu"
            triggerSize="large"
          />
        ),
      }}
    >
      <SaveHelpLines lines={helpLines} />
    </Popover>
  );
}
