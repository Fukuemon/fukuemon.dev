import { createStore } from "../store/store";
import { useStore } from "../store/useStore";

/** 画面のキーボードで入力しているかと、ファイルのタブも隠すか。 */
export type Typing = Readonly<{ typing: boolean; hideFileTabs: boolean }>;

/** 入力していないときの値。 */
export const NOT_TYPING: Typing = { typing: false, hideFileTabs: false };

/** このページの入力中の状態。記事の枠では記事の知らせが、単独の画面ではページの判定が書く。 */
export const typingStore = createStore<Typing>(NOT_TYPING);

/** 入力中の状態を読み、変わると描き直す。 */
export const useTyping = () => useStore(typingStore);
