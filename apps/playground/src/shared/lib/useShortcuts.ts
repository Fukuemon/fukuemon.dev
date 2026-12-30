import { type RefObject, createContext, useEffect, useEffectEvent } from "react";

import { type Shortcut, frameShortcut } from "./shortcuts.logic";

/** キーで呼ぶ操作。渡さない操作のキーは、ブラウザの動きのままにする。 */
export type ShortcutActions = Partial<Record<Shortcut, () => void>>;

/** 枠で受けるキーの操作を、エディタの keymap へ渡す。 */
export const ShortcutActionsContext = createContext<RefObject<ShortcutActions> | null>(null);

const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const handleShortcut = (event: KeyboardEvent, actions: ShortcutActions) => {
  const target = event.target instanceof Element ? event.target : undefined;
  const shortcut = frameShortcut(event, {
    terminal: target?.closest(".xterm") != null,
    field: target?.closest(FIELD) != null,
    dialog: target?.closest("dialog") != null,
  });
  if (shortcut === undefined) return;
  // constraint: ファイルの一覧は文字のキーを全て preventDefault するので、? は受けた後でも扱う
  if (event.defaultPrevented && shortcut !== "help") return;
  const action = shortcut === "blocked" ? undefined : actions[shortcut];
  if (shortcut !== "blocked" && action === undefined) return;
  event.preventDefault();
  action?.();
};

/** ページで押したキーを受ける。先にほかの要素が受けた保存と実行のキーは扱わない。 */
export function useShortcuts(actions: ShortcutActions) {
  const handle = useEffectEvent((event: KeyboardEvent) => handleShortcut(event, actions));
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handle(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
