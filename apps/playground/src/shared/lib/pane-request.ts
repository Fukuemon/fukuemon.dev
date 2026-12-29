/** 記事から受けた、開くペインの要求。focus が true のときは、ペインの主な操作の要素へフォーカスを移す。 */
export type PaneRequest<Pane> = { pane: Pane; focus: boolean };
