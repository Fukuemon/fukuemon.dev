import { createContext } from "react";

/** フォーカスを持つエディタを外したことを、次に作るエディタへ渡す印。 */
export type CarriedFocus = { set: (carried: boolean) => void; get: () => boolean };

/** 印を作る。初めは立てない。 */
export function createCarriedFocus(): CarriedFocus {
  let value = false;
  return { set: (carried) => (value = carried), get: () => value };
}

/** エディタを作り直す要素より上で、印を渡す。渡さないときは、印を EditorPane の中だけで持つ。 */
export const CarriedFocusContext = createContext<CarriedFocus | undefined>(undefined);
