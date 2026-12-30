import { createContext } from "react";

/** 記事の枠の中の画面かを渡す。渡さないときは、単独の画面とする。 */
export const EmbeddedFrameContext = createContext(false);
