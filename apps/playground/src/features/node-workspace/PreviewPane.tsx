import type { OpenPort } from "@fukuemon/node-runtime";
import { Loading, Notice, PreviewFrame } from "@fukuemon/ui";
import { Activity, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { useRuntime, useSelection, useStartup } from "./context";
import {
  BOOTING_TITLE,
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  OPEN_TAB_DESCRIPTION,
  PREVIEW_TIMEOUT_MESSAGE,
  PREVIEW_TIMEOUT_MS,
  WAITING_RUN_MESSAGE,
  WAITING_RUN_TITLE,
  bootFailureMessage,
  bootingMessage,
} from "./messages";
import type { Startup } from "./session-state";
import { watchPreviewLoad } from "./preview-timeout";
import {
  formatPreviewUrl,
  initialPath,
  keepOpenPorts,
  portKey,
  resolveNavigation,
  toAssignedUrl,
} from "./preview-url";

const PREVIEW_BAR_TEST_IDS = {
  reload: "playground-code-reload",
  url: "playground-code-url",
  openTab: "playground-code-open-tab",
};

const NO_PORTS: readonly OpenPort[] = [];
const noPorts = { subscribe: () => () => undefined, getSnapshot: () => NO_PORTS };

/** ポートごとの、欄から開いたパスと、iframe を作り直した回数。 */
type PortView = { path: string; generation: number };
const initialView = (port: OpenPort): PortView => ({ path: initialPath(port.url), generation: 0 });

type PortFrameProps = {
  port: OpenPort;
  /** 開くパス。割り当ての URL の origin に付ける。 */
  path: string;
  /** 再読み込みと、欄から開くたびに増やす。iframe を作り直す。 */
  generation: number;
  /** iframe が PREVIEW_TIMEOUT_MS までに読み込まれないときに呼ぶ。 */
  onTimeout: (port: OpenPort) => void;
};

function PortFrame({ port, path, generation, onTimeout }: PortFrameProps) {
  // Activity で隠すと Effect が止まり、見せると動き直す。読み込んだ世代を持ち、見せ直したときに上限を数え直さない
  const loaded = useRef<number>(undefined);
  const timeout = useEffectEvent(() => onTimeout(port));
  useEffect(
    () => watchPreviewLoad(generation, () => loaded.current, timeout, PREVIEW_TIMEOUT_MS),
    [generation],
  );
  return (
    <iframe
      allow={port.allow}
      key={generation}
      onLoad={() => {
        loaded.current = generation;
      }}
      sandbox={port.sandbox}
      src={toAssignedUrl(port.url, path) ?? port.url}
      title={`${port.port} 番のプレビュー`}
    />
  );
}

/** サーバーが待ち受けるまで、プレビューの代わりに出す、起動の進みと実行待ちの案内。started のときは undefined を返す。 */
function StartupMessage({ startup }: { startup: Startup }) {
  switch (startup.kind) {
    case "installing":
      return (
        <div className="flex flex-col gap-1 p-3" data-testid="playground-code-booting">
          <Loading density="compact" label={BOOTING_TITLE} />
          <p className="text-compact text-text-secondary">{bootingMessage(startup.autoStart)}</p>
        </div>
      );
    case "install-failed":
      return (
        <div className="p-3" data-testid="playground-code-booting">
          <Notice density="compact" isAlert title={INSTALL_FAILED_TITLE} tone="danger">
            {INSTALL_FAILED_MESSAGE}
          </Notice>
        </div>
      );
    case "waiting-run":
      return (
        <div className="p-3" data-testid="playground-code-waiting-run">
          <Notice density="compact" title={WAITING_RUN_TITLE}>
            {WAITING_RUN_MESSAGE}
          </Notice>
        </div>
      );
    case "started":
      return undefined;
  }
}

/**
 * プレビューのペイン。選んだポートのページを iframe で出し、欄に `localhost:<ポート><パス>` の形で URL を出す。
 * 欄に別のポートの URL を入れると、そのポートに切り替える。待ち受けていないポートと、`localhost:<ポート>` の形でない文字では何も開かない。
 * 選んでいないポートの iframe も、Activity で隠して残す。ポートを切り替えても、ページの状態が消えないためである。
 * 読み込まれないポートは、そのポートを選んだときにだけ理由を出し、ほかのポートの iframe は残す。
 * 読み込まれなかった印と開いたパスは、そのポートが一覧から消えると消える。サーバーを起動し直したときに、印とパスが残らないためである。
 */
export function PreviewPane() {
  const { runtime, reason } = useRuntime();
  const startup = useStartup();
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
  const active = ports.find((port) => port.port === selection.preview) ?? ports[0];
  const activeTimedOut = active !== undefined && timedOut.has(portKey(active));

  const onTimeout = (port: OpenPort) =>
    setTimedOut((current) => new Set(current).add(portKey(port)));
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
  const navigate = (input: string) => {
    const target = resolveNavigation(input, ports);
    if (target === undefined) return;
    const { port, path } = target;
    open(port, path);
    if (port !== active) dispatch({ type: "select-preview", port: port.port });
  };
  const openTab = (port: OpenPort) => {
    const url = toAssignedUrl(port.url, viewOf(port).path) ?? port.url;
    window.open(url, "_blank", "noopener");
  };

  const waiting = reason === undefined && active === undefined && startup.kind !== "started";
  return (
    <PreviewFrame
      onNavigate={active && navigate}
      onOpenTab={active && (() => openTab(active))}
      onReload={active && (() => open(active, viewOf(active).path))}
      openTabDescription={OPEN_TAB_DESCRIPTION}
      state={
        reason !== undefined
          ? { kind: "error", title: "プレビューを開けません", message: bootFailureMessage(reason) }
          : active === undefined && !waiting
            ? { kind: "loading", label: "サーバーが待ち受けるのを待っています" }
            : undefined
      }
      // 起動中と実行待ちの案内には、プレビューの testid を付けない。モックでも、待ち受けた後だけプレビューがある
      testIds={{
        ...PREVIEW_BAR_TEST_IDS,
        frame: active === undefined ? undefined : "playground-code-preview",
      }}
      url={active ? formatPreviewUrl({ port: active.port, path: viewOf(active).path }) : ""}
    >
      {waiting && <StartupMessage startup={startup} />}
      {activeTimedOut && (
        <div className="p-4">
          <Notice isAlert title="プレビューを開けません" tone="danger">
            {PREVIEW_TIMEOUT_MESSAGE}
          </Notice>
        </div>
      )}
      {ports.map((port) => (
        <Activity key={port.port} mode={port === active && !activeTimedOut ? "visible" : "hidden"}>
          <PortFrame
            generation={viewOf(port).generation}
            onTimeout={onTimeout}
            path={viewOf(port).path}
            port={port}
          />
        </Activity>
      ))}
    </PreviewFrame>
  );
}

/** 実行環境の起動を待つ間の、プレビューのペイン。起動の進みを出す。 */
export function PreviewPending() {
  const startup = useStartup();
  return (
    <PreviewFrame testIds={PREVIEW_BAR_TEST_IDS} url="">
      <StartupMessage startup={startup} />
    </PreviewFrame>
  );
}
