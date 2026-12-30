import { type ComponentProps, createContext, use } from "react";
import { createPortal } from "react-dom";

/** 帯を出す先と、出す先が `main` の中か。`undefined` は呼んだ場所に描き、`slot` が `null` の間は出す先がまだ無いので描かない。 */
export const HeaderSlotContext = createContext<
  { slot: HTMLElement | null; inMain: boolean } | undefined
>(undefined);

/** `<header>` 要素の帯。`HeaderSlotContext` に出す先があるときは、そこへ描く。 */
export function PageHeader(props: ComponentProps<"header">) {
  const target = use(HeaderSlotContext);
  // constraint: axe は `role="main"` の中の `header` も banner とみなすので、`main` の中では役割を外す
  const header = <header {...props} role={target?.inMain ? "none" : undefined} />;
  if (target === undefined) return header;
  return target.slot && createPortal(header, target.slot);
}
