import { createContext } from "react";

/** フォーカスを持つエディタを外したことを、次に作るエディタへ渡す印。 */
export type CarriedFocus = { set: (carried: boolean) => void; get: () => boolean };

/** 印を作る。初めは立てない。 */
export function createCarriedFocus(): CarriedFocus {
  let value = false;
  return { set: (carried) => (value = carried), get: () => value };
}

/** エディタを作り直す要素より上で、ファイルのエディタの印を渡す。渡さないときは、印を EditorPane の中だけで持つ。 */
export const CarriedFocusContext = createContext<CarriedFocus | undefined>(undefined);

/** SQL の入力欄の印を渡す。ファイルのエディタと同時に作り直すので、印を分ける。渡さないときは、引き継がない。 */
export const CarriedSqlFocusContext = createContext<CarriedFocus | undefined>(undefined);

/** 記事の枠の中かを、入力欄へ渡す。渡さないときは、単独の画面とする。 */
export const EmbeddedEditorContext = createContext(false);
