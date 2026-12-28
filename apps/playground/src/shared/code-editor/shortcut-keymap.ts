import { type Extension, Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import type { RefObject } from "react";

import { isAcceptedKey, shortcutKey } from "../lib/shortcuts.logic";
import type { ShortcutActions } from "../lib/useShortcuts";

/** エディタの中の保存と実行のキー。ブラウザの「ページを保存」を止める。 */
export const shortcutKeymap = (actions: RefObject<ShortcutActions> | null): Extension =>
  // constraint: 既定の keymap は Mod-Enter で空の行を足すので、それより先に受ける
  Prec.highest(
    keymap.of([
      {
        any: (_view, event) => {
          const shortcut = shortcutKey(event);
          if (shortcut !== "save" && shortcut !== "run") return false;
          event.preventDefault();
          if (isAcceptedKey(event)) actions?.current[shortcut]?.();
          return true;
        },
      },
    ]),
  );
