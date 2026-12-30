import { createStore } from "../store/store";

/** 記事のウィンドウの高さが 500px 未満か。記事の知らせが書き、知らせを受けない画面では false のままである。 */
export const lowArticleWindowStore = createStore(false);
