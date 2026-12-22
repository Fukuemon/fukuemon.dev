import type { OpenPort } from "@fukuemon/node-runtime";
import { Notice, PreviewFrame } from "@fukuemon/ui";

import { useRuntime, useStartup } from "./useRuntimeContext";
import {
  OPEN_TAB_DESCRIPTION,
  PREVIEW_BAR_TEST_IDS,
  PREVIEW_TIMEOUT_MESSAGE,
  bootFailureMessage,
  waitingServerLabel,
} from "./messages.logic";
import { PortFrame } from "./PortFrame.container";
import { formatPreviewUrl, toAssignedUrl } from "./preview-url.logic";
import { StartupMessage } from "./StartupMessage.view";
import { usePreviewPorts } from "./usePreviewPorts";
import styles from "./PreviewPane.module.css";

/**
 * プレビューのペイン。選んだポートのページを iframe で出し、欄に `localhost:<ポート><パス>` の形で URL を出す。
 * 選んでいないポートの iframe も、Activity で隠して残す。ポートを切り替えても、ページの状態が消えないためである。
 * 読み込まれないポートは、そのポートを選んだときにだけ理由を出し、ほかのポートの iframe は残す。
 */
export function PreviewPane() {
  const { reason } = useRuntime();
  const startup = useStartup();
  const { ports, active, activeTimedOut, viewOf, open, onTimeout, navigate } = usePreviewPorts();
  const openTab = (port: OpenPort) => {
    const url = toAssignedUrl(port.url, viewOf(port).path) ?? port.url;
    window.open(url, "_blank", "noopener");
  };

  const waiting = reason === undefined && active === undefined && startup.kind !== "started";
  return (
    <PreviewFrame
      onNavigate={active && navigate}
      // constraint: 中継のページを使う URL は、別のタブで直接開くと中継のページが無いので、ボタンを出さない
      onOpenTab={active && active.relayUrl === undefined ? () => openTab(active) : undefined}
      onReload={active && (() => open(active, viewOf(active).path))}
      openTabDescription={OPEN_TAB_DESCRIPTION}
      state={
        reason !== undefined
          ? { kind: "error", title: "プレビューを開けません", message: bootFailureMessage(reason) }
          : active === undefined && !waiting
            ? { kind: "loading", label: waitingServerLabel(startup) }
            : undefined
      }
      // constraint: 起動中と実行待ちの案内には、プレビューの testid を付けない。E2E のモックでも、待ち受けた後だけプレビューがある
      testIds={{
        ...PREVIEW_BAR_TEST_IDS,
        frame: active === undefined ? undefined : "playground-code-preview",
      }}
      url={active ? formatPreviewUrl({ port: active.port, path: viewOf(active).path }) : ""}
    >
      {waiting && <StartupMessage startup={startup} />}
      {activeTimedOut && (
        <div className={styles["timeout"]}>
          <Notice isAlert title="プレビューを開けません" tone="danger">
            {PREVIEW_TIMEOUT_MESSAGE}
          </Notice>
        </div>
      )}
      {ports.map((port) => (
        <PortFrame
          generation={viewOf(port).generation}
          isVisible={port === active && !activeTimedOut}
          key={port.port}
          onTimeout={onTimeout}
          path={viewOf(port).path}
          port={port}
        />
      ))}
    </PreviewFrame>
  );
}
