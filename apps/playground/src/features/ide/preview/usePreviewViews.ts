import { createContext, useEffect, useState } from "react";

import type { RuntimeResult } from "../session/session-state.logic";
import { keepOpenPorts } from "./preview-url.logic";

/** ポートごとの、欄から開いたパスと、iframe を作り直した回数。 */
export type PortView = { path: string; generation: number };

/** ポートごとの `PortView` と、書き換える関数。 */
export type PreviewViews = {
  views: ReadonlyMap<string, PortView>;
  setViews: (
    update: (current: ReadonlyMap<string, PortView>) => ReadonlyMap<string, PortView>,
  ) => void;
};

export const PreviewViewsContext = createContext<PreviewViews | null>(null);

/**
 * プレビューで開いたパスを持つ。配置が替わるとプレビューのペインは作り直されるので、ペインより外で呼ぶ。
 * 一覧から消えたポートのパスは、ペインが無い間も落とす。サーバーを起動し直したときに、古いパスが残らないためである。
 *
 * @param runtime - 今の実行環境の Promise。起動し直すと替わる
 */
export function usePreviewViews(runtime: Promise<RuntimeResult>): PreviewViews {
  const [views, setViews] = useState<ReadonlyMap<string, PortView>>(new Map());
  useEffect(() => {
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    void runtime.then((result) => {
      if (stopped || result.kind !== "running") return;
      const { ports } = result.runtime;
      const drop = () => {
        // constraint: 更新関数は描き直しまで遅れて呼ばれることがあるので、一覧は通知の時点で読む
        const open = ports.getSnapshot();
        setViews((current) => {
          const next = keepOpenPorts(current, open);
          return next.size === current.size ? current : next;
        });
      };
      drop();
      unsubscribe = ports.subscribe(drop);
    });
    return () => {
      stopped = true;
      unsubscribe?.();
    };
  }, [runtime]);
  return { views, setViews };
}
