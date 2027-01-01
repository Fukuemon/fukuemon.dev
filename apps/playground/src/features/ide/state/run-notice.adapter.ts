import { createStore } from "../../../shared/store/store";

/**
 * キーの列の「実行」を Toast で知らせている間の状態。
 * after より後の起動の失敗と、startQuiet の間の起動中の題は、Toast が読み上げる。
 */
export type RunNotice = Readonly<{ after: number; startQuiet: boolean }>;

/** 出している側の Toolbar と、読み上げを省く側の配置で共有する。 */
export const runNoticeStore = createStore<RunNotice | undefined>(undefined);
