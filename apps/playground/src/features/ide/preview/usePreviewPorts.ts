import type { OpenPort } from "@fukuemon/node-runtime";
import { useState, useSyncExternalStore } from "react";

import { useRuntime, useSelection } from "../state/useRuntimeContext";
import { initialPath, keepOpenPorts, portKey, resolveNavigation } from "./preview-url.logic";

const NO_PORTS: readonly OpenPort[] = [];
const noPorts = { subscribe: () => () => undefined, getSnapshot: () => NO_PORTS };

/** ポートごとの、欄から開いたパスと、iframe を作り直した回数。 */
type PortView = { path: string; generation: number };
const initialView = (port: OpenPort): PortView => ({ path: initialPath(port.url), generation: 0 });

/**
 * プレビューのペインのポートの選択と、ポートごとに開いたパスと読み込まれなかった印を持つ。
 * 欄に別のポートの URL を入れると、そのポートに切り替える。待ち受けていないポートと、`localhost:<ポート>` の形でない文字では何も開かない。
 * 読み込まれなかった印と開いたパスは、そのポートが一覧から消えると消える。サーバーを起動し直したときに、印とパスが残らないためである。
 */
export function usePreviewPorts(fallback?: number) {
  const { runtime } = useRuntime();
  const { selection, dispatch } = useSelection();
  const store = runtime?.ports ?? noPorts;
  const ports = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [views, setViews] = useState<ReadonlyMap<string, PortView>>(new Map());
  const [timedOut, setTimedOut] = useState<ReadonlySet<string>>(new Set());
  const [shownPorts, setShownPorts] = useState(ports);
  if (shownPorts !== ports) {
    setShownPorts(ports);
    const openKeys = new Set(ports.map(portKey));
    setTimedOut((current) => new Set([...current].filter((key) => openKeys.has(key))));
    setViews((current) => keepOpenPorts(current, ports));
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
