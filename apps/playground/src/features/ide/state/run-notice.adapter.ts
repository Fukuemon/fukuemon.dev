import { createStore } from "../../../shared/store/store";

/**
 * キーの列の「実行」で始めた今の実行を、Toast で知らせているか。
 * この間の起動中の題は開始の Toast が読む。画面が出るか、次の実行か起動し直しを始めると終わる。
 */
export const runNoticedStore = createStore(false);

/**
 * Toast が題を読み終えた失敗。サーバーの起動の失敗はその回数、実行環境の起動の失敗は "boot" にする。
 * 知らせ終えた後も、その失敗が消えるまで残す。先に消すと、残っている失敗の題をもう一度読む。
 */
export const readFailureStore = createStore<number | "boot" | undefined>(undefined);
