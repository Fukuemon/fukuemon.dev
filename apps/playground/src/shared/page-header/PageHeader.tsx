import { type ComponentProps, createContext, use } from "react";
import { createPortal } from "react-dom";

/** 帯を出す先。`undefined` は呼んだ場所に描き、`null` は出す先がまだ無いので描かない。 */
export const HeaderSlotContext = createContext<HTMLElement | null | undefined>(undefined);

/** `<header>` 要素の帯。`HeaderSlotContext` に出す先があるときは、そこへ描く。 */
export function PageHeader(props: ComponentProps<"header">) {
  const slot = use(HeaderSlotContext);
  const header = <header {...props} />;
  if (slot === undefined) return header;
  return slot && createPortal(header, slot);
}
