import type { OpenPort } from "@fukuemon/node-runtime";
import { use, useState, useSyncExternalStore } from "react";

import { useRuntime, useSelection } from "../state/useRuntimeContext";
import { initialPath, portKey, resolveNavigation } from "./preview-url.logic";
import { type PortView, PreviewViewsContext } from "./usePreviewViews";

const NO_PORTS: readonly OpenPort[] = [];
const noPorts = { subscribe: () => () => undefined, getSnapshot: () => NO_PORTS };

const initialView = (port: OpenPort): PortView => ({ path: initialPath(port.url), generation: 0 });

/**
 * プレビューのペインのポートの選択と、読み込まれなかった印を持つ。ポートごとに開いたパスは `PreviewViewsContext` から読む。
 * 欄に別のポートの URL を入れると、そのポートに切り替える。待ち受けていないポートと、`localhost:<ポート>` の形でない文字では何も開かない。
 * 読み込まれなかった印は、そのポートが一覧から消えると消える。サーバーを起動し直したときに、印が残らないためである。
 */
export function usePreviewPorts(fallback?: number) {
  const { runtime } = useRuntime();
  const { selection, dispatch } = useSelection();
  const store = runtime?.ports ?? noPorts;
  const ports = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const previewViews = use(PreviewViewsContext);
  if (!previewViews) throw new Error("PreviewViewsContext の provider が無い");
  const { views, setViews } = previewViews;
  const [timedOut, setTimedOut] = useState<ReadonlySet<string>>(new Set());
  const [shownPorts, setShownPorts] = useState(ports);
  if (shownPorts !== ports) {
    setShownPorts(ports);
    const openKeys = new Set(ports.map(portKey));
    setTimedOut((current) => new Set([...current].filter((key) => openKeys.has(key))));
  }
  const viewOf = (port: OpenPort) => views.get(portKey(port)) ?? initialView(port);
  const active =
    ports.find((port) => port.port === selection.preview) ??
    ports.find((port) => port.port === fallback) ??
    ports[0];

  /** port のパスを開き、iframe を作り直す。読み込まれなかった印は外す。 */
  const open = (port: OpenPort, path: string) => {
    setTimedOut((current) => {
      const next = new Set(current);
      next.delete(portKey(port));
      return next;
    });
    setViews((current) => {
      const view = current.get(portKey(port)) ?? initialView(port);
      return new Map(current).set(portKey(port), { path, generation: view.generation + 1 });
    });
  };

  return {
    ports,
    /** 出すポート。選んだポートが一覧に無いときは fallback で、それも無いときは最初のポートである。 */
    active,
    activeTimedOut: active !== undefined && timedOut.has(portKey(active)),
    viewOf,
    open,
    onTimeout: (port: OpenPort) => setTimedOut((current) => new Set(current).add(portKey(port))),
    navigate: (input: string) => {
      const target = resolveNavigation(input, ports);
      if (target === undefined) return;
      const { port, path } = target;
      open(port, path);
      if (port !== active) dispatch({ type: "select-preview", port: port.port });
    },
  };
}
